/**
 * Provider-neutral local TTS sidecar adapter.
 *
 * FireRedTTS2, Breeze-TTS-2, and Ming-3.0-TTS (0.5B / Tiny / Audio-Flash) are
 * local Python/MLX or SGLang-Omni runtimes rather than Node libraries. The
 * Gateway talks to a localhost sidecar contract (`/v1/tts` or SGLang-Omni
 * `/v1/audio/speech`) so model installation stays outside the agent process
 * and remains portable. The response may be raw PCM/WAV or JSON with base64
 * audio.
 */

function pcmFromWav(buffer) {
  if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF') return buffer
  let offset = 12
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4)
    if (id === 'data') return buffer.subarray(offset + 8, offset + 8 + size)
    offset += 8 + size + (size % 2)
  }
  return buffer
}

function decodeJsonAudio(payload) {
  const value = payload?.audio_base64
    || payload?.audio
    || payload?.pcm
    || payload?.data
  if (typeof value !== 'string' || !value.trim()) return null
  return pcmFromWav(Buffer.from(value, 'base64'))
}

function resolveSidecarEndpoint(baseUrl, defaultEndpointPath = '/v1/tts') {
  const trimmed = String(baseUrl || '').replace(/\/+$/, '')
  if (
    trimmed.endsWith('/v1/tts')
    || trimmed.endsWith('/v1/audio/speech')
  ) {
    return trimmed
  }
  return `${trimmed}${defaultEndpointPath}`
}

export class LocalHttpTtsSynthesizer {
  constructor(cascadeConfig, {
    onAudio,
    fetchImpl = globalThis.fetch,
    provider = 'local-tts',
    baseUrlKey = 'localTtsBaseUrl',
    defaultBaseUrl = 'http://127.0.0.1:8787',
    defaultEndpointPath = '/v1/tts',
  } = {}) {
    const tts = cascadeConfig?.tts || {}
    this.onAudio = onAudio
    this.fetchImpl = fetchImpl
    this.provider = provider
    this.baseUrl = String(tts[baseUrlKey] || defaultBaseUrl).replace(/\/+$/, '')
    this.endpoint = resolveSidecarEndpoint(this.baseUrl, defaultEndpointPath)
    this.voice = String(tts.voice || '').trim()
    this.model = String(tts.model || '').trim()
    this.instruction = String(tts.instruction || '').trim()
    this.refAudio = String(tts.refAudio || tts.referenceAudio || '').trim()
    this.refText = String(tts.refText || tts.referenceText || '').trim()
    this.task = String(tts.task || '').trim()
    this.dialect = String(tts.dialect || '').trim()
    this.sampleRate = Number(tts.sampleRate) || 24000
    this.pending = []
    this.aborted = false
  }

  async start() {
    if (this.aborted) return
    if (typeof this.fetchImpl !== 'function') {
      throw new Error(`${this.provider} TTS 需要可用的 fetch 实现`)
    }
  }

  sendText(text) {
    const value = String(text || '').trim()
    if (!this.aborted && value) this.pending.push(value)
  }

  async finish({ timeoutMs = 120000 } = {}) {
    if (this.aborted) return
    const text = this.pending.splice(0).join('')
    if (!text) return
    const isSglangOmniSpeech = this.endpoint.endsWith('/v1/audio/speech')
    const payload = {
      provider: this.provider,
      model: this.model,
      voice: this.voice,
      text,
      ...(isSglangOmniSpeech ? { input: text, response_format: 'pcm' } : {}),
      instruction: this.instruction,
      sample_rate: this.sampleRate,
      format: 'pcm_s16le',
      stream: false,
      ...(this.refAudio ? { ref_audio: this.refAudio } : {}),
      ...(this.refText ? { ref_text: this.refText } : {}),
      ...(this.task ? { task: this.task } : {}),
      ...(this.dialect ? { dialect: this.dialect } : {}),
    }
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`${this.provider} TTS sidecar failed (${response.status}): ${detail.slice(0, 200)}`)
    }
    const contentType = response.headers.get('content-type') || ''
    const audio = contentType.includes('json')
      ? decodeJsonAudio(await response.json())
      : pcmFromWav(Buffer.from(await response.arrayBuffer()))
    if (!audio?.length) throw new Error(`${this.provider} TTS sidecar returned empty audio`)
    if (!this.aborted) this.onAudio?.(audio)
  }

  abort() {
    this.aborted = true
    this.pending = []
  }
}

export function createLocalHttpTtsSynthesizer(cascadeConfig, handlers, options) {
  return new LocalHttpTtsSynthesizer(cascadeConfig, { ...handlers, ...options })
}
