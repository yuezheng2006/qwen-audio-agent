import test from 'node:test'
import assert from 'node:assert/strict'
import { replaceCloneSample } from '../src/clone-sample-transaction.js'

function decoded(amplitude = .15) {
  const samples = Float32Array.from({ length: 16000 }, (_, i) => amplitude * Math.sin(i * .1))
  return { sampleRate: 16000, length: samples.length, numberOfChannels: 1, getChannelData: () => samples }
}
function session(decode) {
  const previous = new Blob(['previous'])
  const candidate = new Blob(['candidate'])
  let accepted = previous
  let report
  let current = true
  return {
    previous, candidate,
    get accepted() { return accepted },
    get report() { return report },
    invalidate() { current = false },
    replace() {
      return replaceCloneSample(candidate, {
        decode, isCurrent: () => current,
        commit: (blob, check) => { accepted = blob; report = check },
      })
    },
  }
}
test('decode failure preserves the previously accepted sample', async () => {
  const state = session(async () => { throw new Error('corrupt') })
  await assert.rejects(state.replace(), /无法解码/)
  assert.equal(state.accepted, state.previous)
})
test('silent replacement is rejected without deleting the accepted sample', async () => {
  const state = session(async () => decoded(0))
  await assert.rejects(state.replace())
  assert.equal(state.accepted, state.previous)
})
test('clean and warning samples replace atomically after inspection', async () => {
  for (const [amplitude, status] of [[.15, 'checked'], [.002, 'warning']]) {
    const state = session(async () => decoded(amplitude))
    assert.equal(await state.replace(), true)
    assert.equal(state.accepted, state.candidate)
    assert.equal(state.report.status, status)
    assert.equal(state.report.duration, 1)
  }
})
test('pending decode leaves the accepted sample intact and cannot commit after invalidation', async () => {
  let complete
  const pending = new Promise(resolve => { complete = resolve })
  const state = session(() => pending)
  const result = state.replace()
  assert.equal(state.accepted, state.previous)
  state.invalidate()
  complete(decoded())
  assert.equal(await result, false)
  assert.equal(state.accepted, state.previous)
})
test('stale decode failure does not surface an error for a newer operation', async () => {
  let fail
  const pending = new Promise((_, reject) => { fail = reject })
  const state = session(() => pending)
  const result = state.replace()
  state.invalidate()
  fail(new Error('late failure'))
  assert.equal(await result, false)
  assert.equal(state.accepted, state.previous)
})
