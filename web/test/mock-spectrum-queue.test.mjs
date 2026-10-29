import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MOCK_FRAME_SAMPLES,
  createPcmFrameQueue,
  floatSamplesToPcm16,
} from '../../examples/digital-human/providers/mock/spectrum.mjs'

test('conversation mock waits for one upstream frame before painting', () => {
  const queue = createPcmFrameQueue()
  queue.push(floatSamplesToPcm16(new Float32Array(MOCK_FRAME_SAMPLES - 1).fill(0.5)))
  assert.equal(queue.takeFrame(), null)
  queue.push(floatSamplesToPcm16(new Float32Array([0.25, 0.5])))
  const frame = queue.takeFrame()
  assert.equal(frame.length, MOCK_FRAME_SAMPLES)
  assert.equal(queue.queued, 1)
  queue.reset()
  assert.equal(queue.queued, 0)
})
