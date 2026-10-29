import { setTimeout as delay } from 'node:timers/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const execute = promisify(execFile)
const MAX_AUDIO_BYTES = 32 * 1024 * 1024

// Voicebox returns a WAV file, not PCM at the caller's requested rate.
export async function voiceboxWavToPcm(bytes, { sampleRate, signal }) {
  signal.throwIfAborted()
  const directory = await mkdtemp(join(tmpdir(), 'lingora-voicebox-'))
  try {
    const input = join(directory, 'input.wav')
    await writeFile(input, bytes, { signal })
    const { stdout } = await execute(process.env.FFMPEG_BIN || 'ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe',
      '-f', 'wav', '-i', input, '-f', 's16le', '-ac', '1', '-ar', String(sampleRate), 'pipe:1',
    ], { signal, timeout: 30_000, maxBuffer: MAX_AUDIO_BYTES, encoding: 'buffer' })
    return Buffer.from(stdout)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function readBoundedAudio(response, signal) {
  if (Number(response.headers?.get('content-length')) > MAX_AUDIO_BYTES) {
    await response.body?.cancel().catch(() => {})
    throw new Error('Voicebox audio exceeds 32 MiB limit')
  }
  // The fallback supports injected transports without a ReadableStream.
  if (!response.body?.getReader) {
    const bytes = Buffer.from(await response.arrayBuffer())
    signal.throwIfAborted()
    if (bytes.length > MAX_AUDIO_BYTES) throw new Error('Voicebox audio exceeds 32 MiB limit')
    return bytes
  }
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_AUDIO_BYTES) throw new Error('Voicebox audio exceeds 32 MiB limit')
      chunks.push(Buffer.from(value))
    }
    return Buffer.concat(chunks)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Optional external Voicebox service; no model installation or automatic fallback. */
export class VoiceBoxSynthesizer {
  constructor(cascadeConfig, { onAudio, fetchImpl = globalThis.fetch, wavToPcm = voiceboxWavToPcm } = {}) {
    const tts = cascadeConfig?.tts || {}
    this.onAudio = onAudio
    this.fetchImpl = fetchImpl
    this.wavToPcm = wavToPcm
    this.baseUrl = String(tts.voiceboxBaseUrl || process.env.VOICEBOX_BASE_URL || 'http://127.0.0.1:17493').replace(/\/+$/, '')
    this.voice = tts.voice
    this.model = tts.model
    this.sampleRate = tts.sampleRate || 24000
    this.pending = []
    this.aborted = false
    this.controller = new AbortController()
    this.generationId = null
    this.cancelRequest = null
    this.finished = false
  }

  async start() {
    if (this.aborted) return
    // Optional probe. Generation errors are surfaced without retrying the POST.
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/health`, {
        signal: AbortSignal.any([this.controller.signal, AbortSignal.timeout(1500)]),
      })
      await response.body?.cancel().catch(() => {})
    } catch { /* Older servers may not expose health. */ }
  }

  sendText(text) {
    const value = String(text || '').trim()
    if (!this.aborted && !this.finished && !this.finishing && value) this.pending.push(value)
  }

  finish(options = {}) {
    if (this.finishing) return this.finishing
    this.finishing = this.generate(options).finally(() => { this.finished = true })
    return this.finishing
  }

  async generate({ timeoutMs = 120_000 } = {}) {
    if (this.aborted) return
    const text = this.pending.splice(0).join('')
    if (!text) return
    const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(timeoutMs)])
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/speak`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Do not let a Voicebox default personality rewrite the agent's reply.
        body: JSON.stringify({ text, profile: this.voice || undefined, engine: this.model || undefined, personality: false }),
        signal,
      })
      if (!response.ok) throw new Error(`Voicebox /speak failed (${response.status})`)
      let bytes
      let fileResponse = false
      if ((response.headers.get('content-type') || '').includes('application/json')) {
        const payload = await response.json()
        const b64 = payload.audio || payload.pcm || payload.data
        if (typeof b64 === 'string' && b64) {
          if (b64.length > Math.ceil(MAX_AUDIO_BYTES / 3) * 4) throw new Error('Voicebox audio exceeds 32 MiB limit')
          bytes = Buffer.from(b64, 'base64')
        } else {
          this.generationId = typeof payload.id === 'string' ? payload.id.trim() : ''
          if (!this.generationId) throw new Error('Voicebox response missing generation id')
          signal.throwIfAborted()
          const completed = await this.waitForGeneration(signal)
          if (completed.status !== 'completed') throw new Error(`Voicebox generation failed: ${String(completed.error || completed.status).slice(0, 200)}`)
          const audio = await this.fetchImpl(`${this.baseUrl}/audio/${encodeURIComponent(this.generationId)}`, { signal })
          if (!audio.ok) throw new Error(`Voicebox audio download failed (${audio.status})`)
          bytes = await readBoundedAudio(audio, signal)
          fileResponse = true
        }
      } else {
        bytes = await readBoundedAudio(response, signal)
        fileResponse = (response.headers.get('content-type') || '').startsWith('audio/')
      }
      signal.throwIfAborted()
      const isWav = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE'
      if (fileResponse && !isWav) throw new Error('Voicebox returned unsupported audio; expected WAV')
      const pcm = isWav ? await this.wavToPcm(bytes, { sampleRate: this.sampleRate, signal }) : bytes
      signal.throwIfAborted()
      if (!pcm.length || pcm.length % 2) throw new Error('Voicebox returned empty or invalid PCM16 audio')
      this.onAudio?.(pcm)
    } catch (error) {
      // Cancel known remote work on abort, timeout, or broken polling. Never resubmit speech.
      await this.cancelGeneration()
      if (!this.aborted) throw error
    }
  }

  async waitForGeneration(signal) {
    while (true) {
      signal.throwIfAborted()
      const response = await this.fetchImpl(`${this.baseUrl}/history/${encodeURIComponent(this.generationId)}`, { signal })
      if (!response.ok) throw new Error(`Voicebox status request failed (${response.status})`)
      const payload = await response.json()
      if (['completed', 'failed', 'cancelled'].includes(payload.status)) return payload
      if (!['generating', 'loading_model', 'queued'].includes(payload.status)) throw new Error('Voicebox returned unknown generation status')
      await delay(500, undefined, { signal })
    }
  }

  cancelGeneration() {
    if (!this.generationId) return Promise.resolve()
    if (!this.cancelRequest) {
      this.cancelRequest = (async () => {
        try {
          const response = await this.fetchImpl(`${this.baseUrl}/generate/${encodeURIComponent(this.generationId)}/cancel`, {
            method: 'POST', signal: AbortSignal.timeout(2000),
          })
          await response.body?.cancel().catch(() => {})
        } catch { /* Best effort: a disconnected server cannot acknowledge cancellation. */ }
      })()
    }
    return this.cancelRequest
  }

  abort() {
    this.aborted = true
    this.pending = []
    this.controller.abort()
    if (!this.finished) void this.cancelGeneration()
  }
}

export function createVoiceBoxSynthesizer(cascadeConfig, handlers) {
  return new VoiceBoxSynthesizer(cascadeConfig, handlers)
}
