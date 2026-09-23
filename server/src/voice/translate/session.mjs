import { randomUUID } from 'node:crypto'
import { decodePcmBase64, encodePcmBase64 } from '../cascade/pcm.mjs'
import { EnergyVad } from '../cascade/vad.mjs'
import { createRecognizer } from '../cascade/adapters/stt.mjs'
import { createSynthesizer } from '../cascade/adapters/tts.mjs'
import { streamChat } from '../cascade/adapters/llm.mjs'
import {
  SourceChunker,
  asrLanguageHints,
  isGarbageFragment,
  isNativeLiveTranslateEngine,
  joinSpeech,
  resolveLiveTranslateEngine,
  resolveLiveTranslateScenario,
  resolvePacing,
  targetLanguages,
} from '../../../../shared/live-translate.mjs'
import { NativeLiveTranslate } from './native.mjs'
import { buildTranslateMessages, normalizeTranslation } from './translator.mjs'

const INPUT_SAMPLE_RATE = 16000

function id(prefix) {
  return `${prefix}_${randomUUID().replaceAll('-', '')}`
}

function clean(value, fallback = '') {
  return String(value || '').trim() || fallback
}

export class LiveTranslateSession {
  constructor(ws, {
    cascadeConfig,
    log = () => {},
    adapters = {},
    dashscope = {},
  } = {}) {
    this.ws = ws
    this.config = cascadeConfig
    this.log = log
    this.dashscope = dashscope
    this.adapters = {
      createRecognizer,
      createSynthesizer,
      streamChat,
      createVad: options => new EnergyVad(options),
      ...adapters,
    }
    this.native = null
    this.session = {
      id: id('tr'),
      mode: 'one-way',
      sourceLanguage: 'auto',
      targetLanguage: 'zh-CN',
      pacing: 'fast',
      output: 'voice',
      listen: 'always',
      voice: '',
      engine: 'cascade',
      scenario: 'bilingual',
      clone: '',
      phrases: {},
      side: 'source',
    }
    this.knobs = resolvePacing(
      this.session.pacing,
      this.session.sourceLanguage === 'auto' ? 'en' : this.session.sourceLanguage,
    )
    this.chunker = new SourceChunker({ knobs: this.knobs, sourceLanguage: this.session.sourceLanguage })
    this.contextPairs = []
    this.pendingSpeech = []
    this.holdInput = false
    this.work = Promise.resolve()
    this.utterance = null
    this.disposed = false
    this.echoGuardMs = Number(cascadeConfig?.translateEchoGuardMs)
    if (!Number.isFinite(this.echoGuardMs) || this.echoGuardMs < 0) this.echoGuardMs = 400
    this.vad = this.adapters.createVad({
      sampleRate: INPUT_SAMPLE_RATE,
      ...(cascadeConfig?.vad || {}),
      onSpeechStart: () => this.handleSpeechStart(),
      onSpeechEnd: reason => { this.enqueue(() => this.handleSpeechEnd(reason)) },
    })
    ws.on('message', raw => this.handleMessage(raw))
    ws.on('close', () => this.dispose())
    this.emit({ type: 'session.created', session: this.publicSession() })
  }

  publicSession() {
    return {
      ...this.session,
      knobs: this.knobs,
    }
  }

  emit(event) {
    if (this.disposed || this.ws.readyState !== 1) return
    try {
      this.ws.send(JSON.stringify(event))
    } catch (error) {
      this.log(`live-translate emit failed: ${error.message}`)
    }
  }

  handleMessage(raw) {
    let event
    try {
      event = JSON.parse(raw.toString())
    } catch {
      return
    }
    if (event.type === 'session.update') this.applySession(event.session || {})
    else if (event.type === 'audio.append' || event.type === 'input_audio_buffer.append') {
      this.handleAudio(decodePcmBase64(event.audio))
    }     else if (event.type === 'input.start') this.handleSpeechStart(event.side)
    else if (event.type === 'input.stop') this.enqueue(() => this.handleSpeechEnd('client_stop'))
  }

  applySession(patch) {
    const next = { ...this.session, ...patch }
    next.mode = next.mode === 'conversation' ? 'conversation' : 'one-way'
    next.output = next.output === 'text' ? 'text' : 'voice'
    next.listen = next.listen === 'tap' ? 'tap' : 'always'
    next.pacing = clean(next.pacing, 'fast')
    next.sourceLanguage = clean(next.sourceLanguage, 'auto')
    const allowedTargets = new Set(targetLanguages().map(item => item.id))
    next.targetLanguage = allowedTargets.has(next.targetLanguage) ? next.targetLanguage : 'zh-CN'
    next.side = next.side === 'target' ? 'target' : 'source'
    next.voice = clean(next.voice)
    next.engine = resolveLiveTranslateEngine(next.engine).id
    const preset = resolveLiveTranslateScenario(next.scenario)
    next.scenario = preset.id
    next.clone = ['once', 'always', 'never'].includes(next.clone) ? next.clone : preset.clone
    const incoming = next.phrases && typeof next.phrases === 'object' && !Array.isArray(next.phrases)
      ? next.phrases
      : null
    const source = incoming && Object.keys(incoming).length ? incoming : preset.phrases
    const phrases = {}
    for (const [key, val] of Object.entries(source || {})) {
      const from = String(key || '').trim()
      const to = String(val || '').trim()
      if (from && to) phrases[from] = to
    }
    next.phrases = phrases
    this.session = next
    this.knobs = resolvePacing(
      next.pacing,
      this.recognitionLanguage() === 'auto' ? 'en' : this.recognitionLanguage(),
    )
    this.chunker.knobs = this.knobs
    this.chunker.sourceLanguage = this.recognitionLanguage()
    const voice = next.voice
    if (voice) {
      this.config = {
        ...this.config,
        tts: { ...this.config.tts, voice },
      }
    }
    this.emit({ type: 'session.updated', session: this.publicSession() })
    if (isNativeLiveTranslateEngine(next.engine)) {
      if (!this.native) {
        this.native = new NativeLiveTranslate({
          session: this.session,
          emit: event => this.handleNativeEvent(event),
          connect: this.adapters.connectLiveTranslate,
          dashscope: this.dashscope,
          log: this.log,
        })
        this.enqueue(() => this.native.start())
      } else {
        this.native.setSession(this.session)
      }
    } else {
      this.stopNative()
    }
  }

  handleNativeEvent(event) {
    if (event.type === 'audio.delta') this.holdInput = true
    if (event.type === 'audio.done') {
      this.enqueue(async () => {
        if (this.echoGuardMs > 0) {
          await new Promise(resolve => {
            const timer = setTimeout(resolve, this.echoGuardMs)
            timer.unref?.()
          })
        }
        this.holdInput = false
      })
    }
    this.emit(event)
  }

  stopNative() {
    this.native?.dispose()
    this.native = null
  }

  recognitionLanguage() {
    return this.speakingSide() === 'target' ? this.session.targetLanguage : this.session.sourceLanguage
  }

  translationTarget() {
    return this.speakingSide() === 'target' ? this.session.sourceLanguage : this.session.targetLanguage
  }

  speakingSide() {
    return this.session.mode === 'conversation' ? this.session.side : 'source'
  }

  handleAudio(buffer) {
    if (!buffer?.length) return
    if (this.native || isNativeLiveTranslateEngine(this.session.engine)) {
      if (this.session.listen === 'tap' && !this.native?.accepting) return
      this.native?.sendAudio(this.holdInput ? Buffer.alloc(buffer.length) : buffer)
      return
    }
    if (this.holdInput) return
    if (this.utterance) {
      this.utterance.frames.push(buffer)
      try {
        this.utterance.recognizer.sendAudio(buffer)
      } catch (error) {
        this.emit({ type: 'error', message: error.message })
      }
      return
    }
    if (this.session.listen === 'always') this.vad.push(buffer)
  }

  handleSpeechStart(side) {
    if (this.native || isNativeLiveTranslateEngine(this.session.engine)) {
      if (side === 'source' || side === 'target') {
        const changed = this.session.side !== side
        this.session.side = side
        if (changed) this.native?.setSession(this.session)
      }
      this.native?.begin()
      return
    }
    if (this.utterance || this.holdInput) return
    if (side === 'source' || side === 'target') this.session.side = side
    const itemId = id('utt')
    const recognizer = this.adapters.createRecognizer(this.config, {
      onPartial: text => this.handlePartial(text),
      languageHints: asrLanguageHints(this.recognitionLanguage()),
    })
    this.utterance = {
      id: itemId,
      recognizer,
      frames: [],
      transcript: '',
      side: this.speakingSide(),
    }
    this.chunker = new SourceChunker({
      knobs: this.knobs,
      sourceLanguage: this.recognitionLanguage(),
    })
    this.emit({ type: 'pipeline', stage: 'stt' })
    Promise.resolve(recognizer.start()).catch(error => {
      this.emit({ type: 'error', message: error.message })
    })
  }

  handlePartial(text) {
    if (!this.utterance) return
    this.utterance.transcript = String(text || '')
    this.emit({
      type: 'source.partial',
      text: this.utterance.transcript,
      side: this.utterance.side,
    })
    this.commitFragments(this.chunker.push(this.utterance.transcript))
  }

  async handleSpeechEnd() {
    if (this.native || isNativeLiveTranslateEngine(this.session.engine)) {
      this.native?.commit()
      return
    }
    const utterance = this.utterance
    if (!utterance) return
    this.utterance = null
    this.vad.reset()
    let finalText = utterance.transcript
    try {
      const finished = await utterance.recognizer.finish()
      if (finished) finalText = String(finished)
    } catch (error) {
      this.emit({ type: 'error', message: error.message })
    }
    this.emit({
      type: 'source.partial',
      text: finalText,
      side: utterance.side,
    })
    this.commitFragments(this.chunker.push(finalText, { endOfTurn: true }))
    this.enqueue(async () => {
      const queued = this.pendingSpeech.splice(0)
      if (queued.length && this.session.output !== 'text') {
        await this.speak(joinSpeech(queued, this.translationTarget()))
      }
    })
  }

  commitFragments(fragments) {
    for (const fragment of fragments) {
      if (isGarbageFragment(fragment.text)) continue
      const sourceId = id('src')
      this.emit({
        type: 'source.committed',
        id: sourceId,
        text: fragment.text,
        final: fragment.final,
        side: this.speakingSide(),
      })
      this.enqueue(() => this.translateFragment({
        sourceId,
        text: fragment.text,
        final: fragment.final,
      }))
    }
  }

  enqueue(work) {
    this.work = this.work.then(work).catch(error => {
      this.emit({ type: 'error', message: error.message })
    })
    return this.work
  }

  async translateFragment({ sourceId, text, final }) {
    this.emit({ type: 'pipeline', stage: 'llm' })
    const messages = buildTranslateMessages({
      source: text,
      sourceLanguage: this.recognitionLanguage(),
      targetLanguage: this.translationTarget(),
      isFinal: final,
      contextPairs: this.contextPairs.slice(-this.knobs.contextPairs),
    })
    let translated = ''
    const stream = await this.adapters.streamChat(this.config.llm, {
      messages,
      onTextDelta: delta => {
        translated += delta
        const visible = normalizeTranslation(translated)
        if (visible) {
          this.emit({
            type: 'translation.partial',
            sourceId,
            text: visible,
            side: this.speakingSide(),
          })
        }
      },
    })
    const complete = normalizeTranslation(stream?.text || translated)
    if (!complete) return
    this.contextPairs.push({ source: text, target: complete })
    this.emit({
      type: 'translation.committed',
      sourceId,
      text: complete,
      side: this.speakingSide(),
    })
    if (this.session.output === 'text') return
    if (this.session.listen === 'always') {
      this.pendingSpeech.push(complete)
      return
    }
    await this.speak(complete)
  }

  async speak(text) {
    const spoken = String(text || '').trim()
    if (!spoken) return
    this.holdInput = true
    this.vad.reset()
    this.emit({ type: 'pipeline', stage: 'tts' })
    try {
      const synthesizer = this.adapters.createSynthesizer(this.config, {
        onAudio: pcm => {
          this.emit({
            type: 'audio.delta',
            audio: encodePcmBase64(pcm),
            sampleRate: this.config?.tts?.sampleRate || 24000,
          })
        },
      })
      await synthesizer.start()
      synthesizer.sendText(spoken)
      await synthesizer.finish()
      this.emit({ type: 'audio.done' })
    } finally {
      if (this.echoGuardMs > 0) {
        await new Promise(resolve => {
          const timer = setTimeout(resolve, this.echoGuardMs)
          timer.unref?.()
        })
      }
      this.holdInput = false
    }
  }

  dispose() {
    this.disposed = true
    this.stopNative()
    try {
      this.utterance?.recognizer.abort?.()
    } catch {
      // already closed
    }
    this.utterance = null
  }
}
