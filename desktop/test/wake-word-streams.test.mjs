import assert from 'node:assert/strict'
import test from 'node:test'
import { createWakeWordStreamDetector } from '../src/wake-word/stream-detector.mjs'

function fixture(dualStream = false) {
  const streams = []
  const spotter = {
    createStream() {
      const stream = { received: [], queue: [], result: {}, freed: false,
        acceptWaveform(rate, samples) { this.received.push({ rate, samples: [...samples] }) },
        free() { this.freed = true },
      }
      streams.push(stream)
      return stream
    },
    isReady: stream => stream.queue.length > 0,
    decode: stream => { stream.result = { keyword: stream.queue.shift() } },
    getResult: stream => stream.result,
  }
  return { streams, detector: createWakeWordStreamDetector(spotter, { dualStream }) }
}

test('single stream keeps all samples; dual stream offsets by samples across packet boundaries', () => {
  const single = fixture()
  single.detector.accept(new Float32Array([1, 2, 3]))
  assert.equal(single.streams.length, 1)
  assert.deepEqual(single.streams[0].received[0].samples, [1, 2, 3])
  const { streams, detector } = fixture(true)
  detector.accept(new Float32Array(1600).fill(1))
  assert.equal(streams[1].received.length, 0)
  detector.accept(Float32Array.from({ length: 1600 }, (_, index) => index))
  assert.equal(streams[0].received[1].samples.length, 1600)
  assert.equal(streams[1].received[0].samples.length, 640)
  assert.equal(streams[1].received[0].samples[0], 960)
  detector.accept(new Float32Array([42]))
  assert.deepEqual(streams[1].received[1].samples, [42])
  assert.throws(() => detector.accept(new Float32Array(1), 48000), /16000/)
})

test('a keyword in an early decode block is not overwritten by a later empty result', () => {
  const { streams, detector } = fixture()
  streams[0].queue.push('你好千问', '')
  assert.equal(detector.accept(new Float32Array(16000)), true)
  assert.equal(streams[0].freed, true)
  assert.equal(detector.accept(new Float32Array(1600)), false)
})

test('either lane wakes once and resets both feature states and offsets', () => {
  for (const lane of [0, 1]) {
    const { streams, detector } = fixture(true)
    streams[lane].queue.push('你好千问')
    if (lane === 0) streams[1].queue.push('你好千问')
    assert.equal(detector.accept(new Float32Array(3200)), true)
    assert.ok(streams[0].freed && streams[1].freed)
    assert.equal(detector.accept(new Float32Array(1600)), false)
    assert.equal(streams[3].received.length, 0, 'new secondary stream restarts its offset')
  }
})

test('audio gaps release feature state instead of connecting speech across the gap', () => {
  const { streams, detector } = fixture(true)
  detector.accept(new Float32Array(3200))
  streams[0].queue.push('old phrase')
  detector.reset()
  assert.ok(streams[0].freed && streams[1].freed)
  assert.equal(detector.accept(new Float32Array(1600)), false)
  assert.equal(streams[3].received.length, 0)
})
