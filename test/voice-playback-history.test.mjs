import assert from 'node:assert/strict'
import test from 'node:test'
import { playbackHistory } from '../shared/voice-playback-history.mjs'

test('partial playback without alignment never estimates a text prefix', () => {
  const result = playbackHistory({ text: '售价二十万。续航一百公里。', audioMs: 2000, playedMs: 1500, complete: true })
  assert.equal(result.heardText, '')
  assert.equal(result.precision, 'unknown')
  assert.ok(!result.content.includes('二十万'))
})

test('uses only confirmed provider boundaries and rejects out-of-range boundaries', () => {
  const result = playbackHistory({
    text: '第一句。第二句。', audioMs: 2000, playedMs: 1250,
    boundaries: [{ textEnd: 4, audioEndMs: 1000 }, { textEnd: 8, audioEndMs: 2000 }, { textEnd: 100, audioEndMs: 500 }],
  })
  assert.equal(result.heardText, '第一句。')
  assert.equal(result.precision, 'provider-boundary')
})

test('only fully generated and fully played audio confirms the complete text', () => {
  const options = { text: '完整回答。', audioMs: 1000, playedMs: 1000 }
  assert.equal(playbackHistory(options).heardText, '')
  assert.equal(playbackHistory({ ...options, complete: true }).content, options.text)
  assert.equal(playbackHistory({ ...options, playedMs: 0 }).heardText, '')
  assert.equal(playbackHistory({ ...options, playedMs: undefined }).precision, 'unknown')
  assert.equal(playbackHistory({ ...options, audioMs: 0, complete: true }).heardText, '')
})
