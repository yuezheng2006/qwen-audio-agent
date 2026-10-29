import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseRecording } from '../src/recording-lifecycle.js'

test('release detaches all callbacks before stop and releases every track', () => {
  let stops = 0
  const recorder = {
    state: 'recording',
    onstop() { assert.fail('cancelled capture must not publish') },
    ondataavailable() {}, onerror() {},
    stop() {
      assert.equal(this.ondataavailable, null)
      assert.equal(this.onerror, null)
      this.onstop?.()
    },
  }
  releaseRecording(recorder, { getTracks: () => [{ stop() { stops++ } }, { stop() { stops++ } }] })
  assert.equal(stops, 2)
})
test('tracks still release if stopping the recorder throws', () => {
  let released = false
  const error = releaseRecording({ state: 'recording', stop() { throw new Error('device lost') } }, {
    getTracks: () => [{ stop() { released = true } }],
  })
  assert.match(error.message, /device lost/)
  assert.equal(released, true)
})
test('inactive and absent recorders are safe to release', () => {
  releaseRecording(null, null)
  releaseRecording({ state: 'inactive', stop() { assert.fail('already stopped') } }, null)
})
