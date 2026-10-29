import test from 'node:test'
import assert from 'node:assert/strict'
import { SileroVad, createCascadeVad } from '../src/voice/cascade/silero-vad.mjs'

function fixture(options = {}) {
  const events = []
  let speech = false
  let queued = false
  let frames = 0
  let resets = 0
  const detector = { acceptWaveform(samples) { assert.equal(samples.length, 512); frames++ }, isDetected: () => speech, isEmpty: () => !queued, pop() { queued = false }, reset() { resets++; speech = false; queued = false } }
  const vad = new SileroVad({ onSpeechStart: () => events.push('start'), onSpeechEnd: reason => events.push(reason), ...options }, { createDetector: () => detector })
  return { vad, events, speech(value) { speech = value }, end() { speech = false; queued = true }, get frames() { return frames }, get resets() { return resets } }
}

test('Silero buffers arbitrary byte boundaries into exact inference windows', () => {
  const f = fixture()
  f.vad.push(Buffer.alloc(777))
  assert.equal(f.frames, 0)
  f.vad.push(Buffer.alloc(1271))
  assert.equal(f.frames, 2)
  assert.equal(f.vad.pending.length, 0)
  assert.deepEqual(f.events, [])
  f.speech(true); f.vad.push(Buffer.alloc(1024)); f.vad.push(Buffer.alloc(1024))
  assert.deepEqual(f.events, ['start'])
  f.end(); f.vad.push(Buffer.alloc(1024)); f.vad.push(Buffer.alloc(1024))
  assert.deepEqual(f.events, ['start', 'silence'])
})

test('Silero max duration resets detector while zero disables the cap', () => {
  const capped = fixture({ minSpeechMs: 32, maxSpeechMs: 96 })
  capped.speech(true); capped.vad.push(Buffer.alloc(3072))
  assert.deepEqual(capped.events, ['start', 'max_duration'])
  assert.equal(capped.resets, 1)
  const uncapped = fixture({ maxSpeechMs: 0 })
  uncapped.speech(true); uncapped.vad.push(Buffer.alloc(1024 * 500))
  assert.deepEqual(uncapped.events, ['start'])
})

test('Silero disposal clears pending input, produces no final turn, and ignores late frames', () => {
  const f = fixture(); f.speech(true); f.vad.push(Buffer.alloc(1100))
  f.vad.dispose(); f.vad.dispose(); f.vad.push(Buffer.alloc(2048))
  assert.equal(f.frames, 1)
  assert.equal(f.vad.pending.length, 0)
  assert.deepEqual(f.events, ['start'])
})

test('each Silero instance has independent recurrent state', () => {
  const a = fixture(); const b = fixture()
  a.speech(true); a.vad.push(Buffer.alloc(1024)); b.vad.push(Buffer.alloc(1024))
  assert.deepEqual(a.events, ['start']); assert.deepEqual(b.events, [])
})

test('missing model falls back visibly without requiring the native library', () => {
  const logs = []
  const vad = createCascadeVad({ provider: 'silero', modelPath: '/nonexistent/silero.onnx' }, { log: msg => logs.push(msg) })
  assert.equal(vad.provider, 'energy')
  assert.equal(vad.fallbackReason, 'silero_unavailable')
  assert.match(logs[0], /回退/)
  assert.equal(createCascadeVad().provider, 'energy')
})
