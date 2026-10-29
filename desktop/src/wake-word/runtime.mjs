import { normalizeWakeWordPhrases, normalizeWakeWordThreshold, normalizeWakeWordKeywordThresholds, normalizeWakeWordMaxActivePaths } from '../../../shared/wake-word-config.mjs'
import { Worker } from 'node:worker_threads'

export class DesktopWakeWordRuntime {
  constructor({ modelRoot, phrases, threshold, keywordThresholds, maxActivePaths, dualStream = false, onDetected, onError, WorkerClass = Worker, now = Date.now, cooldownMs = 1500 }) {
    this.modelRoot = modelRoot
    this.phrases = normalizeWakeWordPhrases(phrases)
    this.threshold = normalizeWakeWordThreshold(threshold)
    this.keywordThresholds = normalizeWakeWordKeywordThresholds(keywordThresholds, this.phrases)
    this.maxActivePaths = normalizeWakeWordMaxActivePaths(maxActivePaths)
    this.dualStream = dualStream === true
    this.now = now
    this.cooldownMs = cooldownMs
    this.lastDetectedAt = -Infinity
    this.pendingAudio = 0
    this.error = ''
    this.resetRequired = false
    this.onDetected = onDetected
    this.onError = onError
    this.WorkerClass = WorkerClass
    this.worker = null
    this.enabled = false
    this.ready = false
  }

  snapshot() {
    return {
      state: !this.enabled ? 'disabled' : this.error ? 'error' : this.ready ? 'ready' : 'loading',
      error: this.error, phrases: this.phrases, threshold: this.threshold,
      keywordThresholds: this.keywordThresholds, maxActivePaths: this.maxActivePaths, dualStream: this.dualStream,
    }
  }

  configure({ phrases = this.phrases, threshold = this.threshold, keywordThresholds = this.keywordThresholds, maxActivePaths = this.maxActivePaths, dualStream = this.dualStream } = {}) {
    const nextPhrases = normalizeWakeWordPhrases(phrases)
    const nextThreshold = normalizeWakeWordThreshold(threshold)
    const nextKeywords = normalizeWakeWordKeywordThresholds(keywordThresholds, nextPhrases)
    const nextPaths = normalizeWakeWordMaxActivePaths(maxActivePaths)
    const nextDual = dualStream === true
    if (this.phrases === nextPhrases && this.threshold === nextThreshold
      && this.keywordThresholds === nextKeywords && this.maxActivePaths === nextPaths && this.dualStream === nextDual) return
    this.phrases = nextPhrases
    this.threshold = nextThreshold
    this.keywordThresholds = nextKeywords
    this.maxActivePaths = nextPaths
    this.dualStream = nextDual
    this.stop()
    if (this.enabled) this.#start()
  }

  setEnabled(enabled) {
    this.enabled = enabled === true
    if (this.enabled) this.#start()
    else this.stop()
  }

  accept(audio, sampleRate = 16_000) {
    if (!this.enabled || !this.ready || !this.worker || !audio) return false
    if (sampleRate !== 16_000 || this.pendingAudio >= 8) {
      this.resetRequired = true
      return false
    }
    if (this.resetRequired) {
      this.worker.postMessage({ type: 'reset' })
      this.resetRequired = false
    }
    this.pendingAudio += 1
    this.worker.postMessage({ type: 'audio', audio, sampleRate })
    return true
  }

  #start() {
    if (this.worker) return
    this.error = ''
    this.pendingAudio = 0
    const worker = new this.WorkerClass(
      new URL('./worker.mjs', import.meta.url),
      { workerData: { modelRoot: this.modelRoot, phrases: this.phrases, threshold: this.threshold, keywordThresholds: this.keywordThresholds, maxActivePaths: this.maxActivePaths, dualStream: this.dualStream } },
    )
    this.worker = worker
    worker.on('message', message => {
      if (worker !== this.worker) return
      if (message?.type === 'ready') this.ready = true
      if (message?.type === 'processed') this.pendingAudio = Math.max(0, this.pendingAudio - 1)
      if (message?.type === 'detected' && this.now() - this.lastDetectedAt >= this.cooldownMs) {
        this.lastDetectedAt = this.now()
        this.onDetected?.()
      }
      if (message?.type === 'error') {
        this.error = String(message.message || '唤醒引擎加载失败')
        this.onError?.(new Error(message.message))
        this.stop()
      }
    })
    worker.on('error', error => {
      if (worker !== this.worker) return
      this.error = error.message
      this.onError?.(error)
      this.stop()
    })
    worker.on('exit', code => {
      if (worker !== this.worker) return
      this.worker = null
      this.ready = false
      this.error = `唤醒引擎已退出（${code}），请重新启用`
    })
  }

  stop() {
    const worker = this.worker
    this.worker = null
    this.ready = false
    this.pendingAudio = 0
    this.resetRequired = false
    worker?.terminate()
  }
}
