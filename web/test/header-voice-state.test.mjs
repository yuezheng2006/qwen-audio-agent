import assert from 'node:assert/strict'
import test from 'node:test'
import { providerOptions, currentVoiceSummary, conversationVoiceChoices, speakerIdentityLabel, voiceChoiceSelected, voiceSwitchPrompt, mergeVoiceProfilePayload } from '../src/header-voice-state.js'

test('header provider choices deduplicate without replacing the follow-server preference', () => {
  const providers = [{ key: 'cascade', label: 'Cascade' }, { key: 'dashscope' }, { key: 'cascade' }]
  const result = providerOptions(providers, '', 'cascade')
  assert.deepEqual(result.options, [{ value: 'cascade', label: '级联对话' }, { value: 'dashscope', label: '通义实时' }])
  assert.equal(result.effectiveSelected, 'cascade')
  assert.equal(result.followsDefault, true)
  assert.equal(providerOptions(providers, 'dashscope', 'cascade').effectiveSelected, 'dashscope')
  assert.equal(providerOptions([], '', 'cascade').effectiveSelected, '')
})

test('local full-duplex frontends keep product names in the header picker', () => {
  const result = providerOptions([
    { key: 'minicpm-o', label: 'ModelBest' },
    { key: 'speech-to-speech', label: 'Speech-to-Speech' },
  ], 'minicpm-o', 'cascade')
  assert.deepEqual(result.options, [
    { value: 'minicpm-o', label: '面壁 MiniCPM-o' },
    { value: 'speech-to-speech', label: '本机 Speech-to-Speech' },
  ])
  assert.equal(result.effectiveSelected, 'minicpm-o')
  const voice = currentVoiceSummary({ provider: 'minicpm-o' })
  assert.equal(voice.label, '面壁 MiniCPM-o')
  assert.equal(voice.hasPreview, false)
  assert.match(voice.detail, /本机服务/)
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

test('conversation voice choices keep one row per remote voice for in-dialog picking', () => {
  const profiles = [
    { id: 'draft', label: '赵本山·访谈', provider: 'qwen', remote_voice_id: 'zhao' },
    { id: 'keep', label: '赵本山·降噪', provider: 'qwen', remote_voice_id: 'zhao', has_preview: true },
    { id: 'liu', label: '刘震云·北大·降噪', provider: 'qwen', remote_voice_id: 'liu' },
  ]
  const choices = conversationVoiceChoices(profiles)
  assert.deepEqual(choices.map(item => item.id), ['keep', 'liu'])
  assert.equal(voiceChoiceSelected(choices[0], { voice: 'zhao', provider: 'qwen' }), true)
  assert.equal(voiceChoiceSelected(choices[1], { voice: 'zhao', provider: 'qwen' }), false)
  assert.equal(speakerIdentityLabel({ label: '马云', versionLabel: '马云·降噪' }), '马云')
  assert.equal(speakerIdentityLabel({ label: '自定义音色' }), '')
})
