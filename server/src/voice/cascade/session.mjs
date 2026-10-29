import { playbackHistory } from '../../../../shared/voice-playback-history.mjs'
import { randomUUID } from 'crypto'
import { decodePcmBase64, encodePcmBase64 } from './pcm.mjs'
import { SmartTurn } from './smart-turn.mjs'
import { createCascadeVad } from './silero-vad.mjs'
import { SentenceStream } from './sentence-stream.mjs'
import { CancelScope } from './cancel-scope.mjs'
import {
  POST_COMMIT_BARGE_HOLD_MS,
  buildInterruptedUserContent,
  createBargeInController,
} from './barge-in.mjs'
import { createRecognizer } from './adapters/stt.mjs'
import { createSynthesizer } from './adapters/tts.mjs'
import { streamChat } from './adapters/llm.mjs'
import {
  createTurnContextRetriever,
  renderTurnContext,
} from './turn-context.mjs'
import {
  catalogFromTools,
  formatTurnPlanInstruction,
  keepAmendment,
  resolveExecutableCalls,
  revisionKind,
  stopOpenPlan,
  turnPlanView,
  withTurnPlanTool,
} from './intent-command-plan.mjs'
import { getActiveCapabilityRegistry } from '../../capabilities/active.mjs'
import { level2Turn, level3Stance, level4Floor } from './dialogue-level.mjs'

const MAX_HISTORY_MESSAGES = 60
const PREROLL_MS = 400
const INPUT_SAMPLE_RATE = 16000

function id(prefix) {
  return `${prefix}_${randomUUID().replaceAll('-', '')}`
}

// One CascadeSession serves one Gateway RealtimeFrontend connection and
// speaks the same OpenAI-Realtime-style protocol the DashScope S2S provider
// does, backed by a local VAD -> STT -> LLM -> TTS pipeline.
export class CascadeSession {
  constructor(ws, { cascadeConfig, log = () => {}, adapters = {} }) {
    this.ws = ws
    // Defaults may change while a conversation is active. Keep the current
    // connection stable; the next connection reads the newly selected voice.
    this.config = {
      ...cascadeConfig,
      stt: { ...cascadeConfig.stt },
      llm: { ...cascadeConfig.llm },
      tts: { ...cascadeConfig.tts },
    }
    this.log = log
    this.adapters = {
      createRecognizer,
      createSynthesizer,
      streamChat,
      createTurnContextRetriever,
      ...adapters,
    }
    this.turnContextRetriever = this.adapters.createTurnContextRetriever(this.config, { log })
    this.session = { id: id('sess'), instructions: '', tools: [] }
    this.history = []
    this.openPlan = null
    this.playbackResponses = new Map()
    this.activeResponse = null
    this.responseQueue = []
    this.cancelScope = new CancelScope()
    this.utterance = null
    this.turnGeneration = 0
    this.turnDetector = adapters.turnDetector || new SmartTurn(cascadeConfig.turnDetection, { log })
    this.preroll = []
    this.prerollMs = 0
    this.interruptedText = ''
    this.responseStartedAt = 0
    this.bargeHoldUntil = 0
    this.bargeIn = createBargeInController({
      getSpokenSoFar: () => this.activeResponse?.spokenSoFar || '',
      isHoldActive: () => Date.now() < this.bargeHoldUntil,
      onConfirm: () => this.confirmBargeIn(),
    })
    this.vad = createCascadeVad({
      sampleRate: INPUT_SAMPLE_RATE,
      ...cascadeConfig.vad,
      onSpeechStart: () => this.handleSpeechStart(),
      onSpeechEnd: reason => this.handleVadSpeechEnd(reason),
    }, { log })
    ws.on('message', raw => this.handleMessage(raw))
    ws.on('close', () => this.dispose())
    this.emit({ type: 'session.created', session: { id: this.session.id, turn_detection: { provider: this.turnDetector.provider, ready: Boolean(this.turnDetector.ready), fallbackReason: this.turnDetector.fallbackReason || null }, vad: { provider: this.vad.provider, fallbackReason: this.vad.fallbackReason || null } } })
  }

  isAssistantBusy() {
    return Boolean(this.activeResponse && !this.activeResponse.done)
  }

  emitTiming(name, at = Date.now(), response = this.activeResponse) {
    if (response?.cancelled || response?.done) return
    const started = response?.startedAt || this.responseStartedAt || at
    this.emit({
      type: 'cascade.timing',
      name,
      ms: Math.max(0, at - started),
      response_id: response?.id || null,
    })
  }

  confirmBargeIn() {
    if (!this.isAssistantBusy()) return
    const spoken = this.activeResponse?.spokenSoFar || ''
    if (spoken) this.interruptedText = this.session.playback_tracking ? '' : spoken
    this.responseQueue = []
    this.cancelActiveResponse('user_interruption')
  }

  emit(event) {
    if (this.ws.readyState !== this.ws.OPEN) return
    this.ws.send(JSON.stringify({ event_id: id('event'), ...event }))
  }

  dispose() {
    this.disposed = true
    this.invalidateTurnDecision()
    this.turnDetector.dispose()
    this.vad.dispose?.()
    this.cancelActiveResponse('session_closed')
    this.utterance?.turnContext?.cancel?.()
    this.utterance?.recognizer?.abort()
    this.utterance = null
    this.bargeIn.reset()
    this.cancelScope.reset()
    this.playbackResponses.clear()
  }

  emitForResponse(response, event) {
    if (!this.cancelScope.shouldEmit(response.generation)) return
    if (response.cancelled || response.done) return
    this.emit(event)
  }

  handleMessage(raw) {
    let event
    try {
      event = JSON.parse(raw.toString())
    } catch {
      return
    }
    if (event.type === 'session.update') {
      this.session = { ...this.session, ...(event.session || {}) }
      const voice = String(this.session.voice || '').trim()
      if (voice) {
        // A Gateway voice change reconnects this local session. Keep the
        // selected voice at the session boundary without mutating the shared
        // process-wide cascade configuration.
        this.config = {
          ...this.config,
          tts: { ...this.config.tts, voice },
        }
      }
      this.emit({ type: 'session.updated', session: this.session })
    } else if (event.type === 'input_audio_buffer.append') {
      this.handleAudio(decodePcmBase64(event.audio))
    } else if (event.type === 'conversation.item.create') {
      this.handleItemCreate(event.item || {})
    } else if (event.type === 'response.create') {
      this.enqueueResponse(event.response || {})
    } else if (event.type === 'conversation.playback') {
      this.handlePlayback(event)
    } else if (event.type === 'response.cancel') {
      this.responseQueue = []
      this.cancelActiveResponse('client_cancelled')
    }
  }

  handlePlayback(event) {
    const response = this.playbackResponses.get(event.response_id)
    if (!response || !response.trackPlayback || response.playbackTerminal) return
    if (!['started', 'ended', 'cancelled'].includes(event.status)) return
    const position = event.played_ms
    if (position !== undefined && (!Number.isFinite(position) || position < 0)) return
    if (event.status === 'started') return
    if (event.status === 'ended' && !response.audioComplete) return
    if (Number.isFinite(position)) {
      response.playedMs = Math.max(response.playedMs || 0, Math.min(position, response.audioMs))
    }
    // Legacy clients can confirm a whole completed response without an offset.
    // Cancellation without an offset always stays uncertain.
    if (event.status === 'ended' && response.audioComplete && position === undefined) {
      response.playedMs = response.audioMs
    }
    response.playbackTerminal = event.status
    if (event.status === 'cancelled' && this.activeResponse === response && !response.done) {
      this.cancelActiveResponse('playback_cancelled')
      return
    }
    this.reconcilePlayback(response)
  }

  playbackContent(response) {
    return playbackHistory({
      text: response.spokenSoFar,
      audioMs: response.audioMs,
      playedMs: response.playbackTerminal ? response.playedMs : undefined,
      complete: response.audioComplete,
      boundaries: response.audioBoundaries,
    })
  }

  reconcilePlayback(response) {
    if (!response.trackPlayback || !response.spokenSoFar) return
    const result = this.playbackContent(response)
    if (response.historyMessage) response.historyMessage.content = result.content
    else {
      response.historyMessage = { role: 'assistant', content: result.content }
      this.pushHistory(response.historyMessage)
    }
    this.emit({
      type: 'response.playback_corrected',
      response_id: response.id,
      content: result.content,
      generated_text: response.spokenSoFar,
      playback: {
        playedMs: result.playedMs, precision: result.precision,
        status: response.playbackTerminal || (response.cancelled ? 'cancelled' : 'pending'),
      },
    })
  }

  pushAssistantHistory(response, message) {
    response.historyMessage = message
    if (response.trackPlayback && response.spokenSoFar) message.content = this.playbackContent(response).content
    this.pushHistory(message)
  }

  handleItemCreate(item) {
    if (item.type === 'message') {
      const text = (item.content || [])
        .filter(part => part.type === 'input_text')
        .map(part => part.text)
        .join('\n')
      if (text) this.pushHistory({ role: item.role || 'user', content: text })
    } else if (item.type === 'function_call_output') {
      this.pushHistory({
        role: 'tool',
        tool_call_id: item.call_id,
        content: String(item.output || ''),
      })
    }
    this.emit({ type: 'conversation.item.created', item })
  }

  pushHistory(message) {
    this.history.push(message)
    if (this.history.length > MAX_HISTORY_MESSAGES) {
      this.history.splice(0, this.history.length - MAX_HISTORY_MESSAGES)
      // Never leave an orphan tool result at the head; models reject it.
      while (this.history.length && this.history[0].role === 'tool') {
        this.history.shift()
      }
    }
  }

  // ---- Audio input path -------------------------------------------------

  handleAudio(buffer) {
    if (this.disposed || !buffer.length) return
    if (this.utterance) {
      this.utterance.frames.push(buffer)
      this.utterance.audioBytes += buffer.length
      this.feedRecognizer()
    } else {
      this.preroll.push(buffer)
      this.prerollMs += (buffer.length / 2 / INPUT_SAMPLE_RATE) * 1000
      while (this.prerollMs > PREROLL_MS && this.preroll.length > 1) {
        const dropped = this.preroll.shift()
        this.prerollMs -= (dropped.length / 2 / INPUT_SAMPLE_RATE) * 1000
      }
    }
    this.vad.push(buffer)
    // Bound a turn even if repeated semantic holds extend multiple VAD segments.
    if (this.utterance?.audioBytes >= 16000 * 2 * 60) {
      this.vad.reset()
      void this.handleSpeechEnd()
    }
  }

  handleSpeechStart() {
    if (this.disposed) return
    this.invalidateTurnDecision()
    if (this.utterance) return // Resume the same ASR stream and semantic context.
    // Soft barge-in while the assistant is speaking: wait for STT partials
    // and suppress short backchannels (嗯/好/yeah) before cancelling audio.
    if (this.isAssistantBusy()) {
      this.bargeIn.armSoft()
    } else {
      this.bargeIn.reset()
    }
    const itemId = id('item')
    const utterance = {
      itemId,
      frames: [...this.preroll],
      audioBytes: this.preroll.reduce((sum, frame) => sum + frame.length, 0),
      sentBytes: 0,
      recognizer: null,
      recognizerReady: false,
      turnContext: null,
    }
    this.preroll = []
    this.prerollMs = 0
    this.utterance = utterance
    try {
      utterance.turnContext = this.turnContextRetriever?.openTurn?.({
        sessionId: this.session.id,
        turnId: itemId,
      }) || null
    } catch (error) {
      this.log(`当前轮次记忆初始化失败：${error.message}`)
    }
    this.emit({ type: 'input_audio_buffer.speech_started', item_id: itemId })
    const recognizer = this.adapters.createRecognizer(this.config, {
      onPartial: text => {
        if (this.utterance !== utterance || !text) return
        this.emit({
          type: 'conversation.item.input_audio_transcription.delta',
          item_id: itemId,
          text,
        })
        this.bargeIn.notePartial(text)
        try {
          utterance.turnContext?.partial?.({ text, atMs: Date.now() })
        } catch (error) {
          this.log(`当前轮次记忆预取失败：${error.message}`)
        }
      },
    })
    utterance.recognizer = recognizer
    // Keep the start promise: a short utterance can end before the STT
    // connection is up, and its queued audio must still be flushed then.
    utterance.started = recognizer.start().then(() => {
      utterance.recognizerReady = true
      this.feedRecognizerFor(utterance)
    }).catch(error => {
      this.log(`级联 STT 启动失败：${error.message}`)
      utterance.failed = error
    })
  }

  feedRecognizer() {
    if (this.utterance) this.feedRecognizerFor(this.utterance)
  }

  invalidateTurnDecision() {
    this.turnGeneration += 1
    clearTimeout(this.turnWaitTimer)
    this.turnWaitTimer = null
  }

  async handleVadSpeechEnd(reason) {
    const utterance = this.utterance
    if (!utterance || this.disposed) return
    if (reason !== 'silence' || this.turnDetector.provider !== 'smart-turn') return this.handleSpeechEnd()
    this.invalidateTurnDecision()
    const generation = this.turnGeneration
    // Copy only the most recent 8 seconds, without joining an unbounded turn.
    const recent = []
    let bytes = 0
    for (let i = utterance.frames.length - 1; i >= 0 && bytes < 256000; i--) {
      const frame = utterance.frames[i].subarray(-Math.min(utterance.frames[i].length, 256000 - bytes))
      recent.unshift(frame)
      bytes += frame.length
    }
    let decision
    try { decision = await this.turnDetector.predict(Buffer.concat(recent)) }
    catch { decision = { complete: true, fallbackReason: 'inference_error' } }
    if (this.disposed || generation !== this.turnGeneration || this.utterance !== utterance) return
    this.emit({ type: 'cascade.turn_decision', item_id: utterance.itemId, ...decision })
    if (level2Turn({ turnComplete: decision.complete === true }).act !== 'listen') return this.handleSpeechEnd()
    // Incomplete is a bounded grace period, never an indefinite deadlock.
    this.turnWaitTimer = setTimeout(() => {
      if (!this.disposed && generation === this.turnGeneration && this.utterance === utterance) {
        void this.handleSpeechEnd()
      }
    }, this.config.turnDetection?.maxWaitMs ?? 2000)
  }

  async handleSpeechEnd() {
    this.invalidateTurnDecision()
    const utterance = this.utterance
    if (!utterance) return
    this.utterance = null
    const itemId = utterance.itemId
    const speechEndedAt = Date.now()
    this.emit({ type: 'cascade.timing', name: 'speech_end_detected', ms: 0, item_id: itemId })
    let transcript = ''
    try {
      await utterance.started
      if (this.disposed) { utterance.turnContext?.cancel?.(); return }
      if (utterance.failed) throw utterance.failed
      this.feedRecognizerFor(utterance)
      transcript = await utterance.recognizer.finish()
      if (this.disposed) { utterance.turnContext?.cancel?.(); return }
      this.emit({ type: 'cascade.timing', name: 'asr_finalized', ms: Math.max(0, Date.now() - speechEndedAt), item_id: itemId })
    } catch (error) {
      utterance.turnContext?.cancel?.()
      this.log(`级联 STT 失败：${error.message}`)
      this.bargeIn.reset()
      this.emit({
        type: 'input_audio_buffer.speech_stopped',
        item_id: itemId,
        reason: 'turn_invalid',
      })
      this.emit({
        type: 'conversation.item.input_audio_transcription.failed',
        item_id: itemId,
      })
      return
    }
    const decision = this.bargeIn.decideOnSpeechEnd(transcript)
    if (decision.action === 'wait' || decision.action === 'cancel') {
      this.haltOpenPlan(decision.action === 'cancel' ? 'cancel' : 'pause')
      utterance.turnContext?.cancel?.()
      this.responseQueue = []
      this.cancelActiveResponse('user_requested_wait')
      this.bargeIn.reset()
      this.interruptedText = ''
      this.emit({ type: 'input_audio_buffer.speech_stopped', item_id: itemId })
      this.emit({ type: 'input_audio_buffer.committed', item_id: itemId })
      this.emit({ type: 'conversation.item.input_audio_transcription.completed', item_id: itemId, transcript })
      this.pushHistory({ role: 'user', content: transcript })
      // Respect silence: record the command without opening another LLM/TTS turn.
      return
    }
    if (decision.action === 'suppress') {
      utterance.turnContext?.cancel?.()
      // Backchannel / noise while assistant spoke — keep playback going.
      this.emit({
        type: 'input_audio_buffer.speech_stopped',
        item_id: itemId,
        reason: 'turn_invalid',
      })
      return
    }
    if (!transcript) {
      utterance.turnContext?.cancel?.()
      this.bargeIn.reset()
      this.emit({
        type: 'input_audio_buffer.speech_stopped',
        item_id: itemId,
        reason: 'turn_invalid',
      })
      return
    }
    // Confirmed interrupt (or idle turn): clear queued follow-ups and stop TTS.
    if (this.isAssistantBusy()) {
      this.confirmBargeIn()
    } else {
      this.responseQueue = []
    }
    this.bargeIn.reset()
    const interrupted = this.interruptedText
    this.interruptedText = ''
    const userContent = interrupted
      ? buildInterruptedUserContent(transcript, interrupted)
      : transcript
    this.emit({ type: 'input_audio_buffer.speech_stopped', item_id: itemId })
    this.emit({ type: 'input_audio_buffer.committed', item_id: itemId })
    this.emit({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: itemId,
      transcript,
    })
    let turnContext = null
    try {
      turnContext = await utterance.turnContext?.final?.({
        transcript,
        deadlineMs: 250,
      }) || null
    } catch (error) {
      this.log(`当前轮次记忆检索失败：${error.message}`)
    }
    this.pushHistory({ role: 'user', content: userContent })
    // Absorb trailing "hello hello" / room echo right after the user turn.
    this.bargeHoldUntil = Date.now() + POST_COMMIT_BARGE_HOLD_MS
    this.enqueueResponse({}, { turnContext })
  }

  feedRecognizerFor(utterance) {
    if (!utterance.recognizerReady) return
    while (utterance.sentBytes < utterance.frames.length) {
      utterance.recognizer.sendAudio(utterance.frames[utterance.sentBytes])
      utterance.sentBytes += 1
    }
  }

  // ---- Response path ----------------------------------------------------

  enqueueResponse(payload, { turnContext = null } = {}) {
    this.responseQueue.push({ payload, turnContext })
    this.drainResponses()
  }

  async drainResponses() {
    if (this.activeResponse || !this.responseQueue.length) return
    const queued = this.responseQueue.shift()
    const payload = queued.payload
    this.cancelScope.newResponse()
    const response = {
      id: id('resp'),
      startedAt: Date.now(),
      generation: this.cancelScope.capture(),
      cancelled: false,
      abort: new AbortController(),
      synthesizer: null,
      ttsChain: Promise.resolve(),
      done: false,
      spokenSoFar: '',
      trackPlayback: this.session.playback_tracking === true && this.wantsAudio(payload),
      audioMs: 0,
      audioComplete: false,
      audioBoundaries: [],
      turnContext: queued.turnContext,
      timing: {
        llmFirstToken: false,
        ttsFirstByte: false,
      },
    }
    this.playbackResponses.set(response.id, response)
    while (this.playbackResponses.size > MAX_HISTORY_MESSAGES) {
      this.playbackResponses.delete(this.playbackResponses.keys().next().value)
    }
    this.activeResponse = response
    this.responseStartedAt = Date.now()
    this.emit({ type: 'response.created', response: { id: response.id } })
    try {
      await this.runResponse(response, payload)
      this.finishResponse(response, 'completed')
    } catch (error) {
      if (response.cancelled) {
        this.finishResponse(response, 'cancelled')
      } else {
        this.log(`级联响应失败：${error.message}`)
        this.finishResponse(response, 'failed')
        this.emit({ type: 'error', error: { message: error.message } })
      }
    }
    if (this.activeResponse === response) this.activeResponse = null
    this.drainResponses()
  }

  finishResponse(response, status) {
    if (response.done) return
    response.done = true
    response.synthesizer?.abort()
    this.reconcilePlayback(response)
    this.emit({
      type: 'response.done',
      response: { id: response.id, status },
    })
    this.cancelScope.responseDone(response.generation)
  }

  cancelActiveResponse(reason) {
    const response = this.activeResponse
    if (!response || response.done) return
    response.cancelled = true
    response.cancelReason = reason
    // Advance generation first so in-flight PCM is stale before abort races.
    this.cancelScope.cancel()
    response.abort.abort()
    response.synthesizer?.abort()
    this.finishResponse(response, 'cancelled')
  }

  wantsAudio(payload) {
    const modalities = payload.modalities || this.session.modalities
    if (!Array.isArray(modalities)) return true
    return modalities.includes('audio')
  }

  async runResponse(response, payload) {
    const audio = this.wantsAudio(payload)
    if (payload.cascade_mode === 'speak') {
      await this.speakContent(response, String(payload.content || ''), { audio })
      return
    }
    await this.generate(response, payload, { audio })
  }

  async ensureSynthesizer(response) {
    if (response.synthesizer) return response.synthesizer
    const synthesizer = this.adapters.createSynthesizer(this.config, {
      onTextBoundary: boundary => {
        if (!response.cancelled && !response.done) response.audioBoundaries.push(boundary)
      },
      onAudio: buffer => {
        if (!this.cancelScope.shouldEmit(response.generation) || response.cancelled || response.done) return
        response.audioMs += buffer.length / 2 / this.config.tts.sampleRate * 1000
        if (!response.timing.ttsFirstByte) {
          response.timing.ttsFirstByte = true
          this.emitTiming('tts_first_byte', Date.now(), response)
        }
        this.emitForResponse(response, {
          type: 'response.audio.delta',
          sampleRate: this.config.tts.sampleRate,
          response_id: response.id,
          delta: encodePcmBase64(buffer),
        })
      },
    })
    response.synthesizer = synthesizer
    await synthesizer.start()
    this.emitTiming('tts_connection_ready', Date.now(), response)
    return synthesizer
  }

  async speakContent(response, content, { audio }) {
    if (!content.trim()) return
    response.spokenSoFar = `${response.spokenSoFar || ''}${content}`
    if (audio) {
      const synthesizer = await this.ensureSynthesizer(response)
      this.emitForResponse(response, {
        type: 'response.audio_transcript.delta',
        response_id: response.id,
        delta: content,
      })
      if (!this.cancelScope.shouldEmit(response.generation) || response.cancelled) {
        throw new Error('cancelled')
      }
      synthesizer.sendText(content)
      await synthesizer.finish()
      response.audioComplete = true
      if (response.cancelled || this.cancelScope.isStale(response.generation)) {
        throw new Error('cancelled')
      }
      this.emitForResponse(response, {
        type: 'response.audio_transcript.done',
        response_id: response.id,
        transcript: content,
      })
    } else {
      this.emitForResponse(response, {
        type: 'response.text.delta',
        response_id: response.id,
        delta: content,
      })
      this.emitForResponse(response, {
        type: 'response.text.done',
        response_id: response.id,
        text: content,
      })
    }
    if (!response.cancelled && !this.cancelScope.isStale(response.generation)) {
      this.pushAssistantHistory(response, { role: 'assistant', content })
    }
  }

  buildMessages(payload, turnContext = null) {
    const sections = [this.session.instructions || '']
    if (payload.instructions) sections.push(payload.instructions)
    const system = sections.filter(Boolean).join('\n\n')
    const messages = [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...this.history,
    ]
    const renderedTurnContext = renderTurnContext(turnContext)
    if (renderedTurnContext) messages.push({ role: 'system', content: renderedTurnContext })
    return messages
  }

  messagesForTurn(payload, turnContext, { plan, catalog }) {
    const messages = this.buildMessages(payload, turnContext)
    const stance = level3Stance({
      persona: this.session.persona,
      situation: this.session.situation,
      utterance: this.latestUserText(),
    })
    const note = plan && this.openPlan?.intents?.length && revisionKind(this.latestUserText()) === 'amend'
      ? `\n\n未完成的意图，用户正在补充或改条件。保留这些意图，只更新槽位：${JSON.stringify(this.openPlan.intents)}`
      : ''
    const instruction = `${plan ? `${formatTurnPlanInstruction(catalog)}\n` : ''}${stance.instruction}${note}`
    const system = messages.find(message => message.role === 'system')
    if (system) system.content = `${system.content}\n\n${instruction}`
    else messages.unshift({ role: 'system', content: instruction })
    return messages
  }

  latestUserText() {
    for (let index = this.history.length - 1; index >= 0; index -= 1) {
      if (this.history[index].role === 'user') return String(this.history[index].content || '')
    }
    return ''
  }

  haltOpenPlan(kind) {
    if (!this.openPlan?.intents?.length) return
    const stopped = stopOpenPlan(this.openPlan, kind)
    this.openPlan = { intents: stopped.intents, commands: [] }
    this.emit({
      type: 'response.turn_plan',
      response_id: this.activeResponse?.id || id('resp'),
      intents: turnPlanView(stopped).intents,
      commands: [],
    })
  }

  async generate(response, payload, { audio }) {
    const useTools = payload.tool_choice !== 'none'
      && Array.isArray(this.session.tools)
      && this.session.tools.length > 0
    let spoken = ''
    let synthesizerFailure = null
    const speakSentence = sentence => {
      if (
        response.cancelled
        || response.done
        || this.cancelScope.isStale(response.generation)
      ) return
      spoken += sentence
      response.spokenSoFar = spoken
      if (audio) {
        this.emitForResponse(response, {
          type: 'response.audio_transcript.delta',
          response_id: response.id,
          delta: sentence,
        })
        // Serialize sends: synthesizer startup is asynchronous and a later
        // sentence must never overtake an earlier one.
        response.ttsChain = response.ttsChain
          .then(() => {
            if (
              response.cancelled
              || this.cancelScope.isStale(response.generation)
            ) return null
            return this.ensureSynthesizer(response)
          })
          .then(synthesizer => {
            if (!synthesizer) return
            if (
              response.cancelled
              || this.cancelScope.isStale(response.generation)
            ) return
            synthesizer.sendText(sentence)
          })
          .catch(error => {
            synthesizerFailure = synthesizerFailure || error
          })
      } else {
        this.emitForResponse(response, {
          type: 'response.text.delta',
          response_id: response.id,
          delta: sentence,
        })
      }
    }
    const sentences = new SentenceStream({ onSentence: speakSentence })
    const control = level2Turn({ utterance: this.latestUserText() }).act
    if (control === 'pause' || control === 'cancel') {
      const stopped = stopOpenPlan(this.openPlan, control)
      this.openPlan = { intents: stopped.intents, commands: [] }
      speakSentence(control === 'pause' ? '好，先停在这里。' : '好，这件不做了。')
      await response.ttsChain
      if (synthesizerFailure) throw synthesizerFailure
      if (response.synthesizer) await response.synthesizer.finish()
      if (spoken) {
        this.emitForResponse(response, audio
          ? { type: 'response.audio_transcript.done', response_id: response.id, transcript: spoken }
          : { type: 'response.text.done', response_id: response.id, text: spoken })
      }
      const stoppedView = turnPlanView(stopped)
      if (stoppedView.intents.length) {
        this.emit({
          type: 'response.turn_plan',
          response_id: response.id,
          intents: stoppedView.intents,
          commands: [],
        })
      }
      this.pushAssistantHistory(response, { role: 'assistant', content: spoken })
      return
    }
    const floor = level4Floor({
      utterance: this.latestUserText(),
      addressee: this.session.addressee,
      participants: this.session.participants,
      privateFacts: this.session.privateFacts,
    })
    this.emit({
      type: 'response.dialogue_level',
      response_id: response.id,
      level: floor.level,
      speak: floor.speak,
      reason: floor.reason,
    })
    if (!floor.speak) return
    if (floor.reason === 'withhold') {
      speakSentence(floor.reply)
      await response.ttsChain
      if (synthesizerFailure) throw synthesizerFailure
      if (response.synthesizer) await response.synthesizer.finish()
      if (spoken) {
        this.emitForResponse(response, audio
          ? { type: 'response.audio_transcript.done', response_id: response.id, transcript: spoken }
          : { type: 'response.text.done', response_id: response.id, text: spoken })
      }
      this.pushAssistantHistory(response, { role: 'assistant', content: spoken })
      return
    }
    const catalog = catalogFromTools(
      this.session.tools,
      getActiveCapabilityRegistry()?.listVoiceIntents?.() || [],
    )
    const result = await this.adapters.streamChat(this.config.llm, {
      messages: this.messagesForTurn(payload, response.turnContext, { plan: useTools, catalog }),
      tools: useTools ? withTurnPlanTool(this.session.tools) : [],
      signal: response.abort.signal,
      onTextDelta: text => {
        if (
          response.cancelled
          || this.cancelScope.isStale(response.generation)
        ) return
        if (!response.timing.llmFirstToken) {
          response.timing.llmFirstToken = true
          this.emitTiming('llm_first_token', Date.now(), response)
        }
        sentences.push(text)
      },
    })
    if (response.cancelled || this.cancelScope.isStale(response.generation)) {
      throw new Error('cancelled')
    }
    const dropped = sentences.finish(result.finishReason)
    if (dropped) {
      this.log(`级联 LLM 触顶，按句边界丢弃尾句：${dropped.slice(0, 40)}…`)
    }
    const parsed = resolveExecutableCalls(result.toolCalls, useTools ? catalog : null)
    const resolved = revisionKind(this.latestUserText()) === 'amend'
      ? keepAmendment(this.openPlan, parsed, this.latestUserText())
      : parsed
    if (!spoken && resolved.clarify.length) {
      const question = resolved.clarify.map(item => (
        /[。！？]$/.test(item.ask) ? item.ask : `${item.ask}。`
      )).join('')
      if (question) speakSentence(question)
    }
    await response.ttsChain
    if (synthesizerFailure) throw synthesizerFailure
    if (response.synthesizer) {
      await response.synthesizer.finish()
      response.audioComplete = true
      if (response.cancelled || this.cancelScope.isStale(response.generation)) {
        throw new Error('cancelled')
      }
    }
    if (spoken) {
      this.emitForResponse(response, audio
        ? {
            type: 'response.audio_transcript.done',
            response_id: response.id,
            transcript: spoken,
          }
        : {
            type: 'response.text.done',
            response_id: response.id,
            text: spoken,
          })
    }
    if (response.cancelled || this.cancelScope.isStale(response.generation)) {
      throw new Error('cancelled')
    }
    const planView = turnPlanView(resolved)
    if (planView.intents.length || planView.commands.length) {
      this.emit({
        type: 'response.turn_plan',
        response_id: response.id,
        intents: planView.intents,
        commands: planView.commands,
      })
    }
    if (resolved.intents.length) {
      this.openPlan = { intents: resolved.intents, commands: resolved.calls }
    }
    if (resolved.calls.length) {
      this.pushAssistantHistory(response, {
        role: 'assistant',
        content: spoken || null,
        tool_calls: resolved.calls.map(call => ({
          id: call.callId,
          type: 'function',
          function: { name: call.name, arguments: call.arguments },
        })),
      })
      for (const call of resolved.calls) {
        this.emit({
          type: 'response.function_call_arguments.done',
          response_id: response.id,
          call_id: call.callId,
          name: call.name,
          arguments: call.arguments || '{}',
          intent_id: call.intentId,
        })
      }
    } else if (spoken) {
      this.pushAssistantHistory(response, { role: 'assistant', content: spoken })
    }
  }
}
