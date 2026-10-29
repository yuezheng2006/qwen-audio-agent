import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'

import { DesktopWakeWordRuntime } from '../src/wake-word/runtime.mjs'

class FakeWorker extends EventEmitter {
  static instances = []

  constructor(url, options) {
    super()
    this.url = url
    this.options = options
    this.messages = []
    this.terminated = false
    FakeWorker.instances.push(this)
  }

  postMessage(message) {
    this.messages.push(message)
  }

  terminate() {
    this.terminated = true
  }
}

test('desktop owns wake-word detection and forwards only hidden audio to its worker', () => {
  let detections = 0
  const runtime = new DesktopWakeWordRuntime({
    modelRoot: '/tmp/wake-word',
    onDetected: () => { detections += 1 },
    WorkerClass: FakeWorker,
  })

  assert.equal(runtime.accept('before-ready'), false)
  runtime.setEnabled(true)
  const worker = FakeWorker.instances.at(-1)
  assert.equal(worker.options.workerData.modelRoot, '/tmp/wake-word')
  assert.equal(runtime.accept('before-ready'), false)

  worker.emit('message', { type: 'ready' })
  assert.equal(runtime.accept('pcm', 16_000), true)
  assert.deepEqual(worker.messages, [{
    type: 'audio',
    audio: 'pcm',
    sampleRate: 16_000,
  }])

  worker.emit('message', { type: 'detected' })
  assert.equal(detections, 1)
  runtime.setEnabled(false)
  assert.equal(worker.terminated, true)
  assert.equal(runtime.accept('after-stop'), false)
})

test('reloads custom phrases, ignores stale workers and bounds queued audio', () => {
  let detections = 0
  let clock = 0
  const runtime = new DesktopWakeWordRuntime({ modelRoot: '/tmp/kws', WorkerClass: FakeWorker, now: () => clock, onDetected: () => detections++ })
  runtime.setEnabled(true)
  const old = FakeWorker.instances.at(-1)
  old.emit('message', { type: 'ready' })
  runtime.configure({ phrases: '小峰小峰', threshold: 0.4 })
  assert.equal(old.terminated, true)
  old.emit('message', { type: 'detected' })
  assert.equal(detections, 0)
  const worker = FakeWorker.instances.at(-1)
  assert.equal(worker.options.workerData.phrases, '小峰小峰')
  assert.equal(worker.options.workerData.threshold, 0.4)
  assert.equal(runtime.snapshot().state, 'loading')
  worker.emit('message', { type: 'ready' })
  assert.equal(runtime.snapshot().state, 'ready')
  for (let i = 0; i < 8; i++) assert.equal(runtime.accept('pcm'), true)
  assert.equal(runtime.accept('excess'), false)
  worker.emit('message', { type: 'processed' })
  assert.equal(runtime.accept('next'), true)
  assert.equal(worker.messages.at(-2).type, 'reset')
  worker.emit('message', { type: 'detected' })
  worker.emit('message', { type: 'detected' })
  assert.equal(detections, 1)
  clock = 1600
  worker.emit('message', { type: 'detected' })
  assert.equal(detections, 2)
  worker.emit('message', { type: 'error', message: '词典未收录' })
  assert.equal(runtime.snapshot().state, 'error')
  assert.equal(runtime.snapshot().error, '词典未收录')
  runtime.setEnabled(false)
  assert.equal(runtime.snapshot().state, 'disabled')
})

test('advanced tuning reaches the worker and equivalent settings do not restart it', () => {
  const runtime = new DesktopWakeWordRuntime({ modelRoot: '/tmp/kws', WorkerClass: FakeWorker })
  runtime.setEnabled(true)
  const old = FakeWorker.instances.at(-1)
  runtime.configure({ keywordThresholds: '你好千问=0.1', maxActivePaths: 16, dualStream: true })
  const worker = FakeWorker.instances.at(-1)
  assert.equal(old.terminated, true)
  assert.equal(worker.options.workerData.keywordThresholds, '你好千问=0.1')
  assert.equal(worker.options.workerData.maxActivePaths, 16)
  assert.equal(worker.options.workerData.dualStream, true)
  runtime.configure({ keywordThresholds: ' 你好千问=0.10 ', maxActivePaths: '16', dualStream: true })
  assert.equal(FakeWorker.instances.at(-1), worker)
  assert.throws(() => runtime.configure({ maxActivePaths: 100 }))
  assert.equal(worker.terminated, false)
  runtime.setEnabled(false)
})
