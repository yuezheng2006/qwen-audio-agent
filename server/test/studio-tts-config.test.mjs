import test from 'node:test'
import assert from 'node:assert/strict'
import { studioTtsConfig, studioEngineFor } from '../src/voice/studio/tts-config.mjs'

test('studio TTS never uses another conversation provider credentials or model', () => {
  const config = { dashscopeApiKey: 'studio-key', cascade: { tts: { provider: 'fish', apiKey: 'fish-key', model: 'fish-model', voice: 'fish-voice' } } }
  const studio = studioTtsConfig(config)
  assert.equal(studio.apiKey, 'studio-key')
  assert.equal(studio.voice, '')
  assert.notEqual(studio.model, 'fish-model')
  assert.equal(studio.listenhub.apiKey, '')
  config.listenhubApiKey = 'lh-key'
  assert.equal(studioTtsConfig(config).listenhub.apiKey, 'lh-key')
  assert.notEqual(studioTtsConfig(config).listenhub.apiKey, 'fish-key')
  config.dashscopeApiKey = ''
  assert.equal(studioTtsConfig(config).apiKey, '')
  config.cascade.tts.provider = 'dashscope'
  assert.equal(studioTtsConfig(config).apiKey, 'fish-key')
})

test('studio ListenHub credentials stay separate from DashScope', () => {
  const config = {
    dashscopeApiKey: 'studio-key',
    listenhubApiKey: 'lh-file',
    cascade: { tts: { provider: 'listenhub', apiKey: 'lh-cascade', model: 'flowtts', voice: 'CN-Man-Beijing-V2' } },
  }
  const studio = studioTtsConfig(config)
  assert.equal(studio.apiKey, 'studio-key')
  assert.equal(studio.listenhub.apiKey, 'lh-cascade')
  assert.equal(studio.listenhub.model, 'flowtts')
  assert.equal(studioEngineFor({ provider: 'listenhub', target_model: 'flowtts' }, studio).apiKey, 'lh-cascade')
  assert.equal(studioEngineFor({ provider: 'fish' }, studio).error.code, 'studio_provider_unsupported')
})
