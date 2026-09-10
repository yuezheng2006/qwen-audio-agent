import test from 'node:test'
import assert from 'node:assert/strict'
import { studioTtsConfig } from '../src/voice/studio/tts-config.mjs'

test('studio TTS never uses another conversation provider credentials or model', () => {
  const config = { dashscopeApiKey: 'studio-key', cascade: { tts: { provider: 'fish', apiKey: 'fish-key', model: 'fish-model', voice: 'fish-voice' } } }
  const studio = studioTtsConfig(config)
  assert.equal(studio.apiKey, 'studio-key')
  assert.equal(studio.voice, '')
  assert.notEqual(studio.model, 'fish-model')
  config.dashscopeApiKey = ''
  assert.equal(studioTtsConfig(config).apiKey, '')
  config.cascade.tts.provider = 'dashscope'
  assert.equal(studioTtsConfig(config).apiKey, 'fish-key')
})
