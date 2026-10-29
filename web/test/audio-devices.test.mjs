import test from 'node:test'
import assert from 'node:assert/strict'
import { acquireMicrophoneStream } from '../src/audio-devices.js'

test('microphone request times out and releases a late stream', async () => {
  let resolveDevice
  let stopped = 0
  const request = acquireMicrophoneStream({ getUserMedia: () => new Promise(resolve => { resolveDevice = resolve }) }, {}, { timeoutMs: 5 })
  await assert.rejects(request, { name: 'TimeoutError' })
  resolveDevice({ getTracks: () => [{ stop() { stopped++ } }] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(stopped, 1)
})
test('cancellation releases late devices and leaves a later request usable', async () => {
  let resolveDevice
  let stopped = 0
  const controller = new AbortController()
  const request = acquireMicrophoneStream({ getUserMedia: () => new Promise(resolve => { resolveDevice = resolve }) }, {}, { signal: controller.signal })
  await Promise.resolve()
  controller.abort()
  await assert.rejects(request, { name: 'AbortError' })
  const fresh = { getTracks: () => [{ stop() { assert.fail('new stream must remain live') } }] }
  assert.equal(await acquireMicrophoneStream({ getUserMedia: async () => fresh }), fresh)
  resolveDevice({ getTracks: () => [{ stop() { stopped++ } }] })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(stopped, 1)
})
test('pre-cancelled requests do not open the device and permission errors retain their name', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(acquireMicrophoneStream({ getUserMedia() { assert.fail('must not request') } }, {}, { signal: controller.signal }), { name: 'AbortError' })
  await assert.rejects(acquireMicrophoneStream({ getUserMedia: async () => { throw new DOMException('denied', 'NotAllowedError') } }), { name: 'NotAllowedError' })
})
