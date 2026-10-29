import { Worker } from 'node:worker_threads'
import { existsSync } from 'node:fs'

// Pinned Pipecat Smart Turn v3.2 CPU model (BSD-2-Clause).
export const SMART_TURN_REVISION = '53d313b176f65246e451282d5d03537574f54835'
export const SMART_TURN_MODEL_URL = `https://raw.githubusercontent.com/pipecat-ai/pipecat/${SMART_TURN_REVISION}/src/pipecat/audio/turn/smart_turn/data/smart-turn-v3.2-cpu.onnx`

export class SmartTurn {
  constructor(options = {}, { log = () => {} } = {}) {
    this.options = options
    this.provider = 'vad'
    this.pending = null
    this.sequence = 0
    if (options.provider === 'off' || !options.modelPath || !existsSync(options.modelPath)) {
      this.fallbackReason = options.provider === 'smart-turn' ? 'model_missing' : null
      return
    }
    this.provider = 'smart-turn'
    this.worker = new Worker(new URL('./smart-turn-worker.mjs', import.meta.url), {
      workerData: { modelPath: options.modelPath },
      execArgv: [],
    })
    this.startupTimer = setTimeout(() => this.fail('startup_timeout'), 10000)
    this.startupTimer.unref()
    this.worker.unref()
    this.worker.on('message', message => {
      if (message.ready) { this.ready = true; clearTimeout(this.startupTimer); return }
      if (message.error) { this.fail(message.error); return }
      if (message.id !== this.pending?.id) return
      const { resolve, timer } = this.pending
      clearTimeout(timer)
      this.pending = null
      resolve({ probability: message.probability, complete: message.probability > (options.threshold ?? 0.5) })
    })
    this.worker.on('error', error => { log(`Smart Turn: ${error.message}`); this.fail('inference_error') })
    this.worker.on('exit', () => { if (!this.disposed && this.worker) this.fail('worker_exited') })
  }

  fail(reason) {
    clearTimeout(this.startupTimer)
    this.fallbackReason = reason
    this.provider = 'vad'
    if (this.pending) {
      clearTimeout(this.pending.timer)
      this.pending.resolve({ complete: true, fallbackReason: reason })
      this.pending = null
    }
    const worker = this.worker
    this.worker = null
    worker?.terminate()
  }

  predict(pcm) {
    if (!this.worker || this.disposed) return Promise.resolve({ complete: true, fallbackReason: this.fallbackReason || 'disabled' })
    if (!this.ready) return Promise.resolve({ complete: true, fallbackReason: 'warming_up' })
    // Only one job can occupy the worker. Never accumulate stale audio jobs.
    if (this.pending) return Promise.resolve({ complete: true, fallbackReason: 'busy' })
    return new Promise(resolve => {
      const id = ++this.sequence
      const timer = setTimeout(() => this.fail('inference_timeout'), this.options.timeoutMs ?? 1000)
      this.pending = { id, resolve, timer }
      this.worker.postMessage({ id, pcm: pcm.subarray(-256000) })
    })
  }

  dispose() {
    this.disposed = true
    this.fail('session_closed')
  }
}
