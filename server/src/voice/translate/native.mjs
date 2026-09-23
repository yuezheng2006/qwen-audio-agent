import WebSocket from 'ws'
import { DEFAULT_DASHSCOPE_REALTIME_URL } from '../../../../shared/realtime-provider-definitions.mjs'
import {
  isNativeLiveTranslateEngine,
  liveTranslateLanguageCode,
  resolveLiveTranslateEngine,
  resolveLiveTranslateScenario,
} from '../../../../shared/live-translate.mjs'
import { encodePcmBase64 } from '../cascade/pcm.mjs'

const QWEN3_ASR_REALTIME = 'qwen3-asr-flash-realtime'
const NATIVE_OUTPUT_RATE = 24000

function realtimeUrl(baseUrl, model) {
  const root = String(baseUrl || '').trim() || DEFAULT_DASHSCOPE_REALTIME_URL
  const separator = root.includes('?') ? '&' : '?'
  return `${root}${separator}model=${encodeURIComponent(model)}`
}

function cleanPhraseMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const phrases = {}
  for (const [key, val] of Object.entries(value)) {
    const from = String(key || '').trim()
    const to = String(val || '').trim()
    if (from && to) phrases[from] = to
  }
  return Object.keys(phrases).length ? phrases : undefined
}

export function buildLiveTranslateSessionUpdate({
  engine,
  sourceLanguage = 'auto',
  targetLanguage = 'zh-CN',
  output = 'voice',
  listen = 'always',
  scenario,
  phrases,
  clone,
} = {}) {
  const resolved = resolveLiveTranslateEngine(engine)
  const preset = resolveLiveTranslateScenario(scenario)
  const cloneMode = ['once', 'always', 'never'].includes(clone) ? clone : preset.clone
  const phraseMap = cleanPhraseMap(phrases) || cleanPhraseMap(preset.phrases)
  const target = liveTranslateLanguageCode(targetLanguage) || 'zh'
  const source = liveTranslateLanguageCode(sourceLanguage)
  const modalities = output === 'text' ? ['text'] : ['text', 'audio']
  const transcription = {
    ...(resolved.id === 'qwen3.5' ? { model: QWEN3_ASR_REALTIME } : {}),
    ...(source ? { language: source } : {}),
  }
  const translation = {
    language: target,
    ...(phraseMap ? { corpus: { phrases: phraseMap } } : {}),
  }
  if (resolved.id === 'qwen3.8') {
    const cloneAudio = Boolean(cloneMode) && modalities.includes('audio')
    return {
      output_modalities: modalities,
      translation,
      ...(modalities.includes('audio')
        ? cloneAudio
          ? {
              voice: 'default',
              enable_voice_clone: true,
              voice_clone_options: { frequency: cloneMode },
            }
          : { voice: 'Tina' }
        : {}),
      ...(Object.keys(transcription).length ? { input_audio_transcription: transcription } : {}),
    }
  }
  return {
    modalities,
    translation,
    input_audio_transcription: transcription,
    ...(listen === 'tap' ? { turn_detection: null } : {}),
  }
}

function eventText(event) {
  if (event?.delta) return String(event.delta)
  if (event?.transcript) return String(event.transcript)
  const confirmed = String(event?.text || '')
  const stash = String(event?.stash || '')
  return `${confirmed}${stash}`
}

function itemId(event, fallback = '') {
  return String(event?.item_id || event?.item?.id || event?.response_id || fallback || '')
}

function eventSpeaker(event, mapper = {}) {
  const speaker = String(event?.speaker || event?.speaker_id || event?.item?.speaker || mapper.speaker || '').trim()
  if (speaker) mapper.speaker = speaker
  return speaker
}

function withSpeaker(payload, speaker) {
  return speaker ? { ...payload, speaker } : payload
}

export function mapNativeTranslateEvent(event, mapper = {}, { side = 'source' } = {}) {
  const type = event?.type
  if (!type) return []
  const out = []
  if (
    type === 'conversation.item.input_audio_transcription.delta'
    || type === 'conversation.item.input_audio_transcription.text'
  ) {
    mapper.sourceId = itemId(event, mapper.sourceId)
    mapper.source = type.endsWith('.delta')
      ? `${mapper.source || ''}${eventText(event)}`
      : eventText(event) || mapper.source
    out.push({ type: 'pipeline', stage: 'stt' })
    out.push({ type: 'source.partial', text: mapper.source || '', side })
    if (mapper.sourceId) {
      out.push(withSpeaker({
        type: 'source.committed',
        id: mapper.sourceId,
        text: mapper.source || '',
        side,
      }, eventSpeaker(event, mapper)))
    }
    return out
  }
  if (type === 'conversation.item.input_audio_transcription.completed') {
    mapper.sourceId = itemId(event, mapper.sourceId)
    mapper.source = eventText(event) || mapper.source
    out.push({ type: 'source.partial', text: mapper.source || '', side })
    out.push(withSpeaker({
      type: 'source.committed',
      id: mapper.sourceId,
      text: mapper.source || '',
      side,
    }, eventSpeaker(event, mapper)))
    return out
  }
  if (
    type === 'response.text.delta'
    || type === 'response.audio_transcript.delta'
    || type === 'response.text.text'
    || type === 'response.audio_transcript.text'
  ) {
    if (!mapper.sourceId) mapper.sourceId = itemId(event, 'turn')
    mapper.translation = type.endsWith('.delta')
      ? `${mapper.translation || ''}${eventText(event)}`
      : eventText(event) || mapper.translation
    if (!mapper.sourceCommitted) {
      mapper.sourceCommitted = true
      out.push(withSpeaker({
        type: 'source.committed',
        id: mapper.sourceId,
        text: mapper.source || '',
        side,
      }, eventSpeaker(event, mapper)))
    }
    out.push({ type: 'pipeline', stage: 'llm' })
    out.push(withSpeaker({
      type: 'translation.partial',
      sourceId: mapper.sourceId,
      text: mapper.translation || '',
      side,
    }, eventSpeaker(event, mapper)))
    return out
  }
  if (
    type === 'response.text.done'
    || type === 'response.audio_transcript.done'
    || type === 'response.done'
  ) {
    if (type !== 'response.done' && eventText(event)) mapper.translation = eventText(event)
    if (mapper.sourceId && mapper.translation) {
      out.push(withSpeaker({
        type: 'translation.committed',
        sourceId: mapper.sourceId,
        text: mapper.translation,
        side,
      }, eventSpeaker(event, mapper)))
    }
    if (type === 'response.done') {
      out.push({ type: 'audio.done' })
      mapper.sourceId = ''
      mapper.source = ''
      mapper.translation = ''
      mapper.sourceCommitted = false
      mapper.speaker = ''
    }
    return out
  }
  if (type === 'response.audio.delta' && event.delta) {
    out.push({ type: 'pipeline', stage: 'tts' })
    out.push({
      type: 'audio.delta',
      audio: String(event.delta),
      sampleRate: NATIVE_OUTPUT_RATE,
    })
    return out
  }
  if (type === 'error') {
    out.push({
      type: 'error',
      message: String(event.error?.message || event.message || '翻译失败'),
    })
  }
  return out
}

function defaultConnect({ url, headers }) {
  return new WebSocket(url, { headers })
}

export class NativeLiveTranslate {
  constructor({
    session,
    emit,
    connect = defaultConnect,
    dashscope = {},
    log = () => {},
  }) {
    this.session = session
    this.emit = emit
    this.connect = connect
    this.dashscope = dashscope
    this.log = log
    this.mapper = { sourceId: '', source: '', translation: '', sourceCommitted: false, speaker: '' }
    this.ws = null
    this.open = false
    this.accepting = session.listen !== 'tap'
    this.queue = []
    this.created = false
    this.disposed = false
    this.retries = 0
  }

  setSession(session) {
    this.session = session
    if (this.created && this.ws?.readyState === 1) this.sendUpdate()
  }

  async start() {
    if (this.disposed) return
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return
    const engine = resolveLiveTranslateEngine(this.session.engine)
    if (!isNativeLiveTranslateEngine(engine.id)) return
    const apiKey = String(this.dashscope.apiKey || '').trim()
    if (!apiKey) {
      this.emit({ type: 'error', message: '请先配置通义语音密钥' })
      return
    }
    const url = realtimeUrl(
      this.dashscope.baseUrl || DEFAULT_DASHSCOPE_REALTIME_URL,
      engine.model,
    )
    this.ws = this.connect({
      url,
      headers: { Authorization: `Bearer ${apiKey}` },
    })
    this.ws.on('message', raw => this.handleUpstream(raw))
    this.ws.on('error', error => {
      this.emit({ type: 'error', message: error?.message || '实时翻译通道没有连上' })
    })
    this.ws.on('close', () => {
      this.open = false
      this.ws = null
      this.created = false
      if (this.disposed) return
      if (this.retries >= 2) {
        this.emit({ type: 'error', message: '实时翻译通道断开了' })
        return
      }
      this.retries += 1
      const timer = setTimeout(() => {
        this.start().catch(error => {
          this.emit({ type: 'error', message: error?.message || '实时翻译通道断开了' })
        })
      }, 250)
      timer.unref?.()
    })
    if (this.ws.readyState === 1) return
    await new Promise((resolve, reject) => {
      const fail = error => reject(error || new Error('实时翻译通道没有连上'))
      this.ws.once('open', resolve)
      this.ws.once('error', fail)
    })
  }

  handleUpstream(raw) {
    let event
    try {
      event = JSON.parse(String(raw))
    } catch {
      return
    }
    if (event.type === 'session.created') {
      this.created = true
      this.open = true
      this.retries = 0
      this.sendUpdate()
      this.flushQueue()
      return
    }
    if (event.type === 'session.updated') return
    const mapped = mapNativeTranslateEvent(event, this.mapper, { side: this.session.side || 'source' })
    for (const item of mapped) this.emit(item)
  }

  sendUpdate() {
    if (this.ws?.readyState !== 1) return
    this.ws.send(JSON.stringify({
      type: 'session.update',
      session: buildLiveTranslateSessionUpdate(this.session),
    }))
  }

  begin() {
    this.accepting = true
  }

  commit() {
    this.accepting = this.session.listen !== 'tap'
    if (this.session.engine === 'qwen3.5' && this.ws?.readyState === 1) {
      this.ws.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
    }
  }

  sendAudio(buffer) {
    if (!buffer?.length) return
    if (!this.open || this.ws?.readyState !== 1) {
      this.queue.push(buffer)
      return
    }
    this.flush(buffer)
  }

  flushQueue() {
    for (const chunk of this.queue.splice(0)) this.flush(chunk)
  }

  flush(buffer) {
    if (this.ws?.readyState !== 1) return
    this.ws.send(JSON.stringify({
      type: 'input_audio_buffer.append',
      audio: encodePcmBase64(buffer),
    }))
  }

  dispose() {
    this.disposed = true
    const socket = this.ws
    this.ws = null
    this.open = false
    this.queue.length = 0
    if (!socket || socket.readyState !== 1) return
    try {
      socket.send(JSON.stringify({ type: 'session.finish' }))
    } catch {
      // already closing
    }
    try {
      socket.close()
    } catch {
      // already closed
    }
  }
}
