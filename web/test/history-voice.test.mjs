import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveHistoryVoice } from '../src/studio/history-voice.js'
const profiles = [{ id: 'local', label: '我的声音', provider: 'local-audiocpp' }, { id: 'cloud', label: '我的声音', provider: 'dashscope' }]
test('history uses exact voice identity across providers', () => {
  assert.equal(resolveHistoryVoice(profiles, { profileId: 'local', voice: '我的声音' }), profiles[0])
})
test('missing saved identity never falls back to an identically named voice', () => {
  assert.equal(resolveHistoryVoice(profiles, { profileId: 'deleted', voice: '我的声音' }), null)
})
test('legacy name recovery requires a unique voice', () => {
  assert.equal(resolveHistoryVoice(profiles, { voice: '我的声音' }), null)
  assert.equal(resolveHistoryVoice(profiles.slice(1), { voice: '我的声音' }), profiles[1])
})
