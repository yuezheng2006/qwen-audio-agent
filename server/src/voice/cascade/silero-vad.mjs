import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { EnergyVad } from './vad.mjs'

const require = createRequire(import.meta.url)
export const SILERO_MODEL_SHA256 = '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6'
export const SILERO_MODEL_URL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx'

// The native detector has recurrent state: never share an instance between sessions.
export class SileroVad {
  constructor(options, { createDetector } = {}) {
    this.options = options
    this.provider = 'silero'
    this.pending = Buffer.alloc(0)
    this.speaking = false
    this.elapsedMs = 0
    this.disposed = false
    if ((options.sampleRate || 16000) !== 16000) throw new Error('Silero VAD requires 16 kHz mono PCM16')
    if (!createDetector) {
      // Verify before entering native code: malformed ONNX can abort the process.
      const digest = createHash('sha256').update(readFileSync(options.modelPath)).digest('hex')
      if (digest !== SILERO_MODEL_SHA256) throw new Error('Silero VAD model checksum mismatch')
      const { Vad } = require('sherpa-onnx-node')
      createDetector = config => new Vad(config, 30)
    }
    this.detector = createDetector({
      sileroVad: {
        model: options.modelPath,
        threshold: options.speechThreshold ?? 0.5,
        minSpeechDuration: (options.minSpeechMs ?? 180) / 1000,
        minSilenceDuration: (options.silenceMs ?? 1100) / 1000,
        // Enforce max duration ourselves, including zero = disabled.
        maxSpeechDuration: 86400,
        windowSize: 512,
      },
      sampleRate: 16000, numThreads: 1, debug: false,
    })
  }

  push(buffer) {
    if (this.disposed) return
    this.pending = Buffer.concat([this.pending, buffer])
    while (this.pending.length >= 1024 && !this.disposed) {
      const samples = new Float32Array(512)
      for (let i = 0; i < 512; i++) samples[i] = this.pending.readInt16LE(i * 2) / 32768
      this.pending = this.pending.subarray(1024)
      this.detector.acceptWaveform(samples)
      if (this.detector.isDetected() && !this.speaking) {
        this.speaking = true
        this.elapsedMs = this.options.minSpeechMs ?? 180
        this.options.onSpeechStart?.()
      }
      if (this.speaking) this.elapsedMs += 32
      let ended = false
      while (!this.detector.isEmpty()) { this.detector.pop(); ended = true }
      if (ended && this.speaking) this.finish('silence')
      else if (this.speaking && (this.options.maxSpeechMs ?? 12000) > 0
        && this.elapsedMs >= (this.options.maxSpeechMs ?? 12000)) {
        this.detector.reset()
        this.finish('max_duration')
      }
    }
  }

  finish(reason) {
    this.speaking = false
    this.elapsedMs = 0
    this.options.onSpeechEnd?.(reason)
  }

  reset() {
    if (this.disposed) return
    this.pending = Buffer.alloc(0)
    this.speaking = false
    this.elapsedMs = 0
    this.detector.reset()
  }

  dispose() {
    if (this.disposed) return
    this.reset()
    this.disposed = true
    // sherpa-onnx-node owns its External handle; native finalizer releases it.
    this.detector = null
  }
}

export function createCascadeVad(options = {}, { log = () => {}, createDetector } = {}) {
  if (options.provider === 'silero' || (options.provider === 'auto' && existsSync(options.modelPath || ''))) {
    try { return new SileroVad(options, { createDetector }) }
    catch (error) {
      log(`Silero VAD 未就绪，回退能量检测：${error.message}`)
      const fallback = new EnergyVad(options)
      fallback.provider = 'energy'
      fallback.fallbackReason = 'silero_unavailable'
      return fallback
    }
  }
  const vad = new EnergyVad(options)
  vad.provider = 'energy'
  return vad
}
