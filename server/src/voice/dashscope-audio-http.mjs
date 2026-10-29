/**
 * Callable Qwen-Audio-3.1 HTTP clients.
 *
 * Streaming / message ASR stay on the existing inference WebSocket.
 * These helpers cover only contracts published on Model Studio:
 * - qwen-audio-3.1-asr-flash (sync multimodal generation, ≤5 min)
 * - qwen-audio-3.1-asr-flash-filetrans (async file transcription)
 * - qwen-audio-3.1-tts-flash (SpeechSynthesizer HTTP / SSE)
 * - qwen-audio-3.1-tts-next (non-streaming audiogen; result is a download URL)
 *
 * ASR-Next is not implemented: Bailian has not published a model ID for it.
 */

import {
  QWEN_AUDIO_31_ASR_FILETRANS,
  QWEN_AUDIO_31_ASR_FLASH,
  QWEN_AUDIO_31_TTS_FLASH,
  QWEN_AUDIO_31_TTS_NEXT,
  dashscopeWorkspaceOrigin,
} from '../../../shared/qwen-audio-3.1.mjs'

function workspaceOriginFrom(config = {}) {
  const origin = dashscopeWorkspaceOrigin(
    config.workspaceId || config.dashscopeWorkspaceId,
    config.region || config.dashscopeRegion,
  )
  if (!origin) throw new Error('Qwen-Audio-3.1 HTTP 需要 DASHSCOPE_WORKSPACE_ID')
  return origin
}

function authHeaders(apiKey, extra = {}) {
  const key = String(apiKey || '').trim()
  if (!key) throw new Error('Qwen-Audio-3.1 HTTP 需要 DASHSCOPE_API_KEY')
  return {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

async function readJson(response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return { message: text.slice(0, 300) }
  }
}

function fail(response, payload, label) {
  const detail = String(payload?.message || payload?.code || '').trim()
  throw new Error(`${label} failed (${response.status})${detail ? `: ${detail}` : ''}`)
}

export function textFromQwenAudioFlash(payload) {
  return String(
    payload?.output?.text
    || payload?.output?.output?.sentence?.text
    || '',
  ).trim()
}

export async function transcribeQwenAudio31Flash({
  apiKey,
  workspaceId,
  region,
  audioUrl,
  diarization = false,
  languageHints = [],
  fetchImpl = globalThis.fetch,
} = {}) {
  const url = String(audioUrl || '').trim()
  if (!url) throw new Error('qwen-audio-3.1-asr-flash 需要可访问的音频 URL')
  const origin = workspaceOriginFrom({ workspaceId, region })
  const hints = [...new Set(languageHints.map(item => String(item || '').trim()).filter(Boolean))]
  const response = await fetchImpl(
    `${origin}/api/v1/services/aigc/multimodal-generation/generation`,
    {
      method: 'POST',
      headers: authHeaders(apiKey, { 'X-DashScope-SSE': 'disable' }),
      body: JSON.stringify({
        model: QWEN_AUDIO_31_ASR_FLASH,
        input: {
          messages: [{
            role: 'user',
            content: [{ type: 'input_audio', input_audio: { data: url } }],
          }],
        },
        parameters: {
          format: 'wav',
          sample_rate: '16000',
          ...(diarization ? { speaker_diarization_enabled: true } : {}),
          ...(hints.length ? { language_hints: hints } : {}),
        },
      }),
    },
  )
  const payload = await readJson(response)
  if (!response.ok) fail(response, payload, 'qwen-audio-3.1-asr-flash')
  return { model: QWEN_AUDIO_31_ASR_FLASH, text: textFromQwenAudioFlash(payload), raw: payload }
}

export function sentencesFromFileTranscript(payload) {
  const transcripts = payload?.transcripts || []
  const sentences = []
  for (const transcript of transcripts) {
    for (const sentence of transcript?.sentences || []) {
      const text = String(sentence?.text || '').trim()
      if (!text) continue
      sentences.push({
        text,
        beginMs: sentence.begin_time,
        endMs: sentence.end_time,
        ...(sentence.speaker_id == null ? {} : { speakerId: sentence.speaker_id }),
      })
    }
  }
  return sentences
}

export async function transcribeQwenAudio31File({
  apiKey,
  workspaceId,
  region,
  fileUrl,
  diarization = false,
  speakerCount,
  keepDialect = false,
  languageHints = [],
  vocabulary,
  fetchImpl = globalThis.fetch,
  sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms)),
  pollIntervalMs = 1000,
  maxPolls = 8,
} = {}) {
  const url = String(fileUrl || '').trim()
  if (!url) throw new Error('qwen-audio-3.1-asr-flash-filetrans 需要公网文件 URL')
  const origin = workspaceOriginFrom({ workspaceId, region })
  const headers = authHeaders(apiKey)
  const hints = [...new Set(languageHints.map(item => String(item || '').trim()).filter(Boolean))].slice(0, 4)
  const parameters = {}
  if (diarization) parameters.diarization_enabled = true
  if (diarization && Number.isInteger(speakerCount) && speakerCount >= 2 && speakerCount <= 100) {
    parameters.speaker_count = speakerCount
  }
  if (keepDialect) parameters.keep_dialect = true
  if (hints.length) parameters.language_hints = hints
  if (vocabulary && typeof vocabulary === 'object') parameters.vocabulary = vocabulary

  const submitted = await fetchImpl(`${origin}/api/v1/services/audio/asr/transcription`, {
    method: 'POST',
    headers: { ...headers, 'X-DashScope-Async': 'enable' },
    body: JSON.stringify({
      model: QWEN_AUDIO_31_ASR_FILETRANS,
      input: { file_urls: [url] },
      parameters,
    }),
  })
  const submittedPayload = await readJson(submitted)
  if (!submitted.ok) fail(submitted, submittedPayload, 'qwen-audio-3.1-asr-flash-filetrans')
  const taskId = String(submittedPayload?.output?.task_id || '').trim()
  if (!taskId) throw new Error('qwen-audio-3.1-asr-flash-filetrans 没有返回 task_id')

  let task = submittedPayload
  for (let attempt = 0; attempt < maxPolls; attempt += 1) {
    const status = String(task?.output?.task_status || '')
    if (status === 'SUCCEEDED' || status === 'FAILED') break
    await sleepImpl(pollIntervalMs)
    const polled = await fetchImpl(`${origin}/api/v1/tasks/${encodeURIComponent(taskId)}`, {
      method: 'GET',
      headers,
    })
    task = await readJson(polled)
    if (!polled.ok) fail(polled, task, 'qwen-audio-3.1-asr-flash-filetrans query')
  }
  const status = String(task?.output?.task_status || '')
  if (status !== 'SUCCEEDED') {
    throw new Error(`qwen-audio-3.1-asr-flash-filetrans 任务未完成：${status || 'UNKNOWN'}`)
  }
  const result = (task.output.results || [])[0] || {}
  if (result.subtask_status === 'FAILED') {
    throw new Error(`qwen-audio-3.1-asr-flash-filetrans 子任务失败：${result.message || result.code || 'FAILED'}`)
  }
  const transcriptionUrl = String(result.transcription_url || '').trim()
  if (!transcriptionUrl) throw new Error('qwen-audio-3.1-asr-flash-filetrans 没有返回 transcription_url')
  const downloaded = await fetchImpl(transcriptionUrl)
  const transcript = await readJson(downloaded)
  if (!downloaded.ok) fail(downloaded, transcript, 'qwen-audio-3.1-asr-flash-filetrans download')
  const sentences = sentencesFromFileTranscript(transcript)
  return {
    model: QWEN_AUDIO_31_ASR_FILETRANS,
    taskId,
    text: sentences.map(sentence => sentence.text).join(''),
    sentences,
  }
}

function pcmFromAudioBytes(buffer) {
  const data = Buffer.from(buffer)
  if (data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF') {
    let offset = 12
    while (offset + 8 <= data.length) {
      const id = data.toString('ascii', offset, offset + 4)
      const size = data.readUInt32LE(offset + 4)
      if (id === 'data') return data.subarray(offset + 8, offset + 8 + size)
      offset += 8 + size + (size % 2)
    }
  }
  return data
}

function audioFromPayload(payload) {
  const audio = payload?.output?.audio
  if (typeof audio?.data === 'string' && audio.data.trim()) return { base64: audio.data.trim() }
  if (typeof audio?.url === 'string' && audio.url.trim()) return { url: audio.url.trim() }
  return null
}

function parseSseBlock(block) {
  const data = block
    .split('\n')
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trim())
    .join('')
  if (!data || data === '[DONE]') return null
  return JSON.parse(data)
}

async function collectSsePayloads(response) {
  if (!response.body?.getReader) {
    const text = await response.text()
    return text.split(/\n\n/).map(parseSseBlock).filter(Boolean)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const payloads = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let split = buffer.indexOf('\n\n')
    while (split >= 0) {
      const parsed = parseSseBlock(buffer.slice(0, split))
      if (parsed) payloads.push(parsed)
      buffer = buffer.slice(split + 2)
      split = buffer.indexOf('\n\n')
    }
  }
  const tail = parseSseBlock(buffer)
  if (tail) payloads.push(tail)
  return payloads
}

async function bytesFromAudioRef(ref, fetchImpl) {
  if (ref.base64) return pcmFromAudioBytes(Buffer.from(ref.base64, 'base64'))
  const response = await fetchImpl(ref.url)
  if (!response.ok) throw new Error(`音频下载失败 (${response.status})`)
  return pcmFromAudioBytes(Buffer.from(await response.arrayBuffer()))
}

function boundedNumber(value, min, max) {
  const number = Number(value)
  if (!Number.isFinite(number)) return undefined
  return Math.min(max, Math.max(min, number))
}

export async function synthesizeQwenAudio31Flash({
  apiKey,
  workspaceId,
  region,
  text,
  voice,
  sampleRate = 24000,
  rate,
  volume,
  pitch,
  fetchImpl = globalThis.fetch,
} = {}) {
  const spoken = String(text || '').trim()
  const voiceId = String(voice || '').trim()
  if (!spoken) return Buffer.alloc(0)
  if (!voiceId) throw new Error('qwen-audio-3.1-tts-flash 需要 voice')
  const origin = workspaceOriginFrom({ workspaceId, region })
  const input = {
    text: spoken,
    voice: voiceId,
    format: 'pcm',
    sample_rate: sampleRate,
  }
  const speakingRate = boundedNumber(rate, 0.5, 2)
  const level = boundedNumber(volume, 0, 100)
  const pitchRate = boundedNumber(pitch, 0.5, 2)
  if (speakingRate != null) input.rate = speakingRate
  if (level != null) input.volume = Math.round(level)
  if (pitchRate != null) input.pitch = pitchRate
  const response = await fetchImpl(
    `${origin}/api/v1/services/audio/tts/SpeechSynthesizer`,
    {
      method: 'POST',
      headers: authHeaders(apiKey, { 'X-DashScope-SSE': 'enable' }),
      body: JSON.stringify({ model: QWEN_AUDIO_31_TTS_FLASH, input }),
    },
  )
  const contentType = response.headers?.get?.('content-type') || ''
  if (!response.ok) fail(response, await readJson(response), 'qwen-audio-3.1-tts-flash')
  const payloads = contentType.includes('json')
    ? [await readJson(response)]
    : await collectSsePayloads(response)
  const chunks = []
  for (const payload of payloads) {
    const ref = audioFromPayload(payload)
    if (!ref) continue
    const bytes = await bytesFromAudioRef(ref, fetchImpl)
    if (bytes.length) chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

export async function synthesizeQwenAudio31Next({
  apiKey,
  workspaceId,
  region,
  textPrompt,
  references = [],
  sampleRate = 48000,
  channels = 2,
  rate,
  fetchImpl = globalThis.fetch,
} = {}) {
  const prompt = String(textPrompt || '').trim()
  if (!prompt) return Buffer.alloc(0)
  const origin = workspaceOriginFrom({ workspaceId, region })
  const input = {
    text_prompt: prompt,
    format: 'pcm',
    sample_rate: sampleRate,
    channels,
  }
  const speakingRate = boundedNumber(rate, 0.5, 2)
  if (speakingRate != null) input.rate = speakingRate
  const clips = references
    .map(item => {
      if (item?.audio_url) return { audio_url: String(item.audio_url) }
      if (item?.audio_data) return { audio_data: String(item.audio_data) }
      return null
    })
    .filter(Boolean)
    .slice(0, 3)
  if (clips.length) input.references = clips
  const response = await fetchImpl(
    `${origin}/api/v1/services/audio/tts/SpeechSynthesizer`,
    {
      method: 'POST',
      headers: authHeaders(apiKey),
      body: JSON.stringify({ model: QWEN_AUDIO_31_TTS_NEXT, input }),
    },
  )
  const payload = await readJson(response)
  if (!response.ok) fail(response, payload, 'qwen-audio-3.1-tts-next')
  const ref = audioFromPayload(payload)
  if (!ref?.url && !ref?.base64) throw new Error('qwen-audio-3.1-tts-next 没有返回音频')
  return bytesFromAudioRef(ref, fetchImpl)
}

export class QwenAudio31FlashSynthesizer {
  constructor(cascadeConfig, { onAudio, fetchImpl = globalThis.fetch } = {}) {
    const tts = cascadeConfig?.tts || {}
    this.onAudio = onAudio
    this.fetchImpl = fetchImpl
    this.apiKey = tts.apiKey
    this.workspaceId = cascadeConfig?.dashscopeWorkspaceId
    this.region = cascadeConfig?.dashscopeRegion
    this.voice = tts.voice
    this.sampleRate = Number(tts.sampleRate) || 24000
    this.rate = tts.speed
    this.volume = tts.vol
    this.pitch = tts.pitch
    this.pending = []
    this.aborted = false
  }

  async start() {
    if (this.aborted) return
    workspaceOriginFrom(this)
    if (!String(this.apiKey || '').trim()) throw new Error('Qwen-Audio-3.1 HTTP 需要 DASHSCOPE_API_KEY')
    if (!String(this.voice || '').trim()) throw new Error('qwen-audio-3.1-tts-flash 需要 voice')
  }

  sendText(text) {
    const value = String(text || '').trim()
    if (!this.aborted && value) this.pending.push(value)
  }

  async finish() {
    if (this.aborted) return
    const text = this.pending.splice(0).join('')
    if (!text) return
    const audio = await synthesizeQwenAudio31Flash({
      apiKey: this.apiKey,
      workspaceId: this.workspaceId,
      region: this.region,
      text,
      voice: this.voice,
      sampleRate: this.sampleRate,
      rate: this.rate,
      volume: this.volume,
      pitch: this.pitch,
      fetchImpl: this.fetchImpl,
    })
    if (!this.aborted && audio.length) this.onAudio?.(audio)
  }

  abort() {
    this.aborted = true
    this.pending = []
  }
}

export class QwenAudio31NextSynthesizer {
  constructor(cascadeConfig, { onAudio, fetchImpl = globalThis.fetch } = {}) {
    const tts = cascadeConfig?.tts || {}
    this.onAudio = onAudio
    this.fetchImpl = fetchImpl
    this.apiKey = tts.apiKey
    this.workspaceId = cascadeConfig?.dashscopeWorkspaceId
    this.region = cascadeConfig?.dashscopeRegion
    this.sampleRate = Number(tts.sampleRate) || 48000
    this.rate = tts.speed
    this.references = Array.isArray(tts.audiogenReferences) ? tts.audiogenReferences : []
    this.pending = []
    this.aborted = false
  }

  async start() {
    if (this.aborted) return
    workspaceOriginFrom(this)
    if (!String(this.apiKey || '').trim()) throw new Error('Qwen-Audio-3.1 HTTP 需要 DASHSCOPE_API_KEY')
  }

  sendText(text) {
    const value = String(text || '').trim()
    if (!this.aborted && value) this.pending.push(value)
  }

  async finish() {
    if (this.aborted) return
    const textPrompt = this.pending.splice(0).join('\n')
    if (!textPrompt) return
    const audio = await synthesizeQwenAudio31Next({
      apiKey: this.apiKey,
      workspaceId: this.workspaceId,
      region: this.region,
      textPrompt,
      references: this.references,
      sampleRate: this.sampleRate,
      channels: this.sampleRate === 48000 ? 2 : 1,
      rate: this.rate,
      fetchImpl: this.fetchImpl,
    })
    if (!this.aborted && audio.length) this.onAudio?.(audio)
  }

  abort() {
    this.aborted = true
    this.pending = []
  }
}
