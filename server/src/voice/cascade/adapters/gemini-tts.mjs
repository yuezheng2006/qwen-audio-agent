/**
 * Gemini 3.8 Flash TTS adapter (Interactions API).
 *
 * Default cascade path stays DashScope. Opt in with:
 *   CASCADE_TTS_PROVIDER=gemini
 *   GOOGLE_API_KEY=...
 *   GEMINI_TTS_VOICE=Kore          # prebuilt name, or a voice_... id
 *   GEMINI_TTS_MODEL=flash         # flash | flash-lite
 *   GEMINI_TTS_STYLE=warm          # sustained delivery; not spoken aloud
 *
 * Each sentence is one POST. The API returns a WAV; this adapter strips
 * the header and emits PCM16 at the cascade sample rate.
 */

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'
const PUNCT_ONLY = new Set(
  [...'。！？；!?;，,、…~～—-·."\'“”‘’（）()[]【】 \t\n'],
)

export function isSpeakableGeminiText(text) {
  const value = String(text || '').trim()
  if (!value) return false
  return [...value].some(ch => !PUNCT_ONLY.has(ch))
}

export function pcm16FromWav(wav, targetRate = 24000) {
  const buffer = Buffer.isBuffer(wav) ? wav : Buffer.from(wav)
  if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Gemini TTS 返回的不是 WAV')
  }
  let offset = 12
  let sampleRate = targetRate
  let channels = 1
  let bits = 16
  let data = null
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4)
    const start = offset + 8
    if (id === 'fmt ' && start + 16 <= buffer.length) {
      channels = buffer.readUInt16LE(start + 2) || 1
      sampleRate = buffer.readUInt32LE(start + 4) || targetRate
      bits = buffer.readUInt16LE(start + 14) || 16
    } else if (id === 'data') {
      data = buffer.subarray(start, Math.min(start + size, buffer.length))
      break
    }
    offset = start + size + (size % 2)
  }
  if (!data?.length) throw new Error('Gemini TTS WAV 没有音频数据')
  if (bits !== 16) throw new Error(`Gemini TTS 目前只接收 16-bit PCM，收到 ${bits}-bit`)
  let samples = data
  if (channels > 1) {
    const frame = channels * 2
    const mono = Buffer.alloc(Math.floor(samples.length / frame) * 2)
    for (let i = 0, o = 0; i + frame <= samples.length; i += frame, o += 2) {
      mono.writeInt16LE(samples.readInt16LE(i), o)
    }
    samples = mono
  }
  if (samples.length % 2) samples = samples.subarray(0, samples.length - 1)
  if (sampleRate === targetRate) return samples
  return resamplePcm16(samples, sampleRate, targetRate)
}

function resamplePcm16(pcm, fromRate, toRate) {
  const input = pcm.length / 2
  const output = Math.max(1, Math.round(input * toRate / fromRate))
  const result = Buffer.alloc(output * 2)
  for (let i = 0; i < output; i += 1) {
    const position = i * fromRate / toRate
    const index = Math.min(input - 1, Math.floor(position))
    const next = Math.min(input - 1, index + 1)
    const mix = position - index
    const sample = pcm.readInt16LE(index * 2) * (1 - mix) + pcm.readInt16LE(next * 2) * mix
    result.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sample))), i * 2)
  }
  return result
}

export function buildGeminiTtsRequest({ model, voice, text, style }) {
  const content = { type: 'text', text }
  const direction = String(style || '').trim()
  if (direction) {
    content.annotations = [{ type: 'speech_metadata', style: direction }]
  }
  return {
    model,
    input: [{ type: 'user_input', content: [content] }],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [{ voice }],
    },
  }
}

export class GeminiSynthesizer {
  constructor(cascadeConfig, {
    onAudio,
    fetchImpl = globalThis.fetch,
  } = {}) {
    const { tts } = cascadeConfig
    this.onAudio = onAudio
    this.fetchImpl = fetchImpl
    this.aborted = false
    this.apiKey = String(tts.apiKey || '').trim()
    this.voice = String(tts.voice || 'Kore').trim() || 'Kore'
    this.model = String(tts.model || 'gemini-3.8-flash-tts').trim()
    this.style = String(tts.instruction || '').trim()
    this.sampleRate = Number(tts.sampleRate) || 24000
    this.baseUrl = String(tts.geminiBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.queue = Promise.resolve()
    this.failure = null
  }

  async start() {
    if (this.aborted) return
    if (!this.apiKey) {
      throw new Error('Gemini TTS 需要 GOOGLE_API_KEY（或 GEMINI_API_KEY / CASCADE_TTS_API_KEY）')
    }
  }

  sendText(text) {
    const value = String(text || '').trim()
    if (this.aborted || !isSpeakableGeminiText(value)) return
    this.queue = this.queue.then(() => this.#synthesize(value)).catch(error => {
      this.failure = this.failure || error
    })
  }

  async finish({ timeoutMs = 60_000 } = {}) {
    if (this.aborted) return
    const timeout = new Promise((_, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Gemini TTS timed out after ${timeoutMs}ms`)),
        timeoutMs,
      )
      timer.unref?.()
    })
    await Promise.race([this.queue, timeout])
    if (this.failure && !this.aborted) throw this.failure
  }

  abort() {
    this.aborted = true
  }

  async #synthesize(text) {
    if (this.aborted || !isSpeakableGeminiText(text)) return
    const response = await this.fetchImpl(`${this.baseUrl}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify(buildGeminiTtsRequest({
        model: this.model,
        voice: this.voice,
        text,
        style: this.style,
      })),
    })
    if (!response.ok) {
      const detail = await response.text?.().catch(() => '') || ''
      throw new Error(`Gemini TTS failed (${response.status}): ${String(detail).slice(0, 200)}`)
    }
    const payload = await response.json()
    const encoded = payload?.output_audio?.data || payload?.outputAudio?.data
    if (!encoded) throw new Error('Gemini TTS 没有返回音频')
    const pcm = pcm16FromWav(Buffer.from(encoded, 'base64'), this.sampleRate)
    if (!this.aborted && pcm.length) this.onAudio?.(pcm)
  }
}

export function createGeminiSynthesizer(cascadeConfig, handlers) {
  return new GeminiSynthesizer(cascadeConfig, handlers)
}
