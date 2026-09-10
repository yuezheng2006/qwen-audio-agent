import { randomUUID } from 'node:crypto'

const STAGES = {
  speech_start: ['asr', '检测到开始说话'],
  speech_end: ['asr', '检测到停口'],
  asr_final: ['asr', '语音识别已完成'],
  asr_failed: ['asr', '语音识别失败，请检查引擎状态'],
  response_start: ['response', '开始生成回复'],
  llm_first_token: ['llm', '已收到首个模型文本片段'],
  tts_ready: ['tts', '语音合成适配器已就绪'],
  tts_first_byte: ['tts', '网关已收到首个音频片段（并非扬声器播放时间）'],
  response_done: ['response', '回复处理结束'],
  playback_start: ['tts', '收到客户端开始播放回执（非硬件扬声器测量）'],
  error: ['connection', '语音链路报告异常，请检查连接与引擎状态'],
}
const EVENTS = {
  'input_audio_buffer.speech_started': 'speech_start',
  'input_audio_buffer.speech_stopped': 'speech_end',
  'conversation.item.input_audio_transcription.completed': 'asr_final',
  'conversation.item.input_audio_transcription.failed': 'asr_failed',
  'response.created': 'response_start',
  'response.audio.delta': 'tts_first_byte',
  'response.output_audio.delta': 'tts_first_byte',
  'response.done': 'response_done',
  'client.playback.started': 'playback_start',
  error: 'error',
}
const TIMINGS = { speech_end_detected: 'speech_end', asr_finalized: 'asr_final', llm_first_token: 'llm_first_token', tts_connection_ready: 'tts_ready', tts_first_byte: 'tts_first_byte' }
const safeId = value => typeof value === 'string' && /^[\w-]{1,100}$/.test(value) ? value : ''
const boundedMs = value => Number.isFinite(value) && value >= 0 && value <= 86_400_000 ? Math.round(value) : null

export class VoiceDiagnostics {
  constructor({ now = Date.now } = {}) { this.now = now; this.entries = [] }
  list(ownerId) { return this.entries.filter(entry => entry.ownerId === ownerId).map(({ ownerId: _owner, ...entry }) => entry) }
  observe(ownerId, sessionId) {
    let speechAt = null, stopAt = null, cascadeSpeech = false
    const responses = new Map()
    return event => {
      if (!ownerId || !event || typeof event !== 'object') return
      const at = this.now()
      const isTiming = event.type === 'cascade.timing'
      const stage = isTiming ? TIMINGS[event.name] : EVENTS[event.type]
      if (!stage) return
      const responseId = safeId(event.response_id || event.response?.id)
      let response = responses.get(responseId)
      if (stage === 'response_start') {
        response = { at, audio: false, done: false }; responses.set(responseId, response)
        if (responses.size > 64) responses.delete(responses.keys().next().value)
      }
      if (stage === 'speech_start') { speechAt = at; stopAt = null; cascadeSpeech = false }
      if (stage === 'speech_end') {
        if (!isTiming && cascadeSpeech) return
        if (isTiming) cascadeSpeech = true
        stopAt = at
      }
      if (stage === 'asr_final' && !isTiming && cascadeSpeech) return
      if (stage === 'tts_first_byte') {
        if (response?.audio) return
        if (!response) { response = { at: null }; responses.set(responseId, response); if (responses.size > 64) responses.delete(responses.keys().next().value) }
        response.audio = true
      }
      if (stage === 'playback_start') {
        if (!response || response.playback) return
        response.playback = true
      }
      if (stage === 'response_done') { if (response?.done) return; if (response) response.done = true }
      let from = null, durationFrom = null
      if (stage === 'speech_end') { from = speechAt; durationFrom = '说话开始' }
      else if (stage.startsWith('asr_')) { from = stopAt; durationFrom = '停口' }
      else if (stage !== 'response_start') { from = response?.at ?? null; durationFrom = '回复开始' }
      let durationMs = from === null ? null : boundedMs(at - from)
      if (isTiming && ['llm_first_token', 'tts_ready', 'tts_first_byte'].includes(stage)) {
        durationMs = boundedMs(event.ms); durationFrom = '回复开始'
      }
      if (isTiming && stage === 'asr_final') { durationMs = boundedMs(event.ms); durationFrom = '停口' }
      const [category, message] = STAGES[stage]
      this.entries.push({ ownerId, id: randomUUID(), at: new Date(at).toISOString(), level: ['error', 'asr_failed'].includes(stage) ? 'error' : 'info', stage, category, durationMs, durationFrom: durationMs === null ? null : durationFrom, origin: stage === 'playback_start' ? 'client-receipt' : isTiming ? 'cascade' : 'gateway', sessionId: safeId(sessionId), responseId, message })
      if (this.entries.length > 500) this.entries.splice(0, this.entries.length - 500)
    }
  }
}

export function registerVoiceDiagnosticsRoutes(app, { diagnostics }) {
  app.get('/api/diagnostics/voice', (req, res) => {
    if (!req.identity?.ownerId) return res.status(401).json({ error: '需要已认证身份' })
    res.json({ entries: diagnostics.list(req.identity.ownerId), retention: 'gateway-runtime', capacity: 500 })
  })
}
