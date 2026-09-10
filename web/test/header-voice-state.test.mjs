import assert from 'node:assert/strict'
import test from 'node:test'
import { providerOptions, currentVoiceSummary } from '../src/header-voice-state.js'

test('header provider choices deduplicate without replacing the follow-server preference', () => {
  const providers = [{ key: 'cascade', label: 'Cascade' }, { key: 'dashscope' }, { key: 'cascade' }]
  const result = providerOptions(providers, '', 'cascade')
  assert.deepEqual(result.options, [{ value: 'cascade', label: '级联对话' }, { value: 'dashscope', label: '实时对话' }])
  assert.equal(result.effectiveSelected, 'cascade')
  assert.equal(result.followsDefault, true)
  assert.equal(providerOptions(providers, 'dashscope', 'cascade').effectiveSelected, 'dashscope')
  assert.equal(providerOptions([], '', 'cascade').effectiveSelected, '')
})

test('header voice identity matches service and remote voice and only exposes a cached preview', () => {
  const profiles = [{ id: 'a', provider: 'other', remote_voice_id: 'voice-a', label: '错误服务' }, { id: 'b', provider: 'dashscope', remote_voice_id: 'voice-a', label: '青禾 · 轻声', has_preview: true }]
  const voice = currentVoiceSummary({ provider: 'cascade', active: { provider: 'dashscope', voice: 'voice-a' }, profiles })
  assert.equal(voice.label, '青禾')
  assert.equal(voice.versionLabel, '青禾 · 轻声')
  assert.equal(voice.previewUrl, '/api/voice/profiles/b/preview')
  assert.equal(voice.hasPreview, true)
  const unknown = currentVoiceSummary({ provider: 'cascade', active: { provider: 'dashscope', voice: 'unlisted' }, profiles })
  assert.equal(unknown.label, '自定义音色')
  assert.equal(unknown.id, 'unlisted')
  assert.equal(unknown.hasPreview, false)
  assert.equal(currentVoiceSummary({ provider: 'cascade', profiles }).label, '尚未获取音色')
})

test('header does not present cascade voice as a realtime engine voice or trust remote preview URLs', () => {
  assert.equal(currentVoiceSummary().label, '尚未获取音色')
  const profiles = [{ id: 'a', provider: 'dashscope', remote_voice_id: 'voice-a', label: '声音', preview_url: 'https://untrusted.example/audio.wav' }]
  const active = { provider: 'dashscope', voice: 'voice-a' }
  assert.equal(currentVoiceSummary({ provider: 'dashscope', active, profiles }).id, '')
  assert.equal(currentVoiceSummary({ provider: 'cascade', active, profiles }).hasPreview, false)
})
