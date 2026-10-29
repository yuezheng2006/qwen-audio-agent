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
  assert.equal(studioEngineFor({ provider: 'fish', remote_voice_id: 'ref-1' }, studio).error.code, 'studio_fish_unconfigured')
})

test('studio Fish and MiniMax voices keep their own keys and models', () => {
  const studio = studioTtsConfig({
    dashscopeApiKey: 'studio-key',
    fishApiKey: 'fish-studio',
    minimaxApiKey: 'mm-studio',
    minimaxBaseUrl: 'https://api.minimaxi.com',
  })
  const fish = studioEngineFor({ provider: 'fish', remote_voice_id: 'ref-1', targetModel: 'drama-3' }, studio)
  assert.equal(fish.provider, 'fish')
  assert.equal(fish.apiKey, 'fish-studio')
  assert.equal(fish.model, 'drama-3')
  assert.equal(fish.voice, 'ref-1')
  const minimax = studioEngineFor({ provider: 'minimax', remoteId: 'ttv-1', target_model: 'speech-2.8-hd' }, studio)
  assert.equal(minimax.provider, 'minimax')
  assert.equal(minimax.apiKey, 'mm-studio')
  assert.equal(minimax.model, 'speech-2.8-hd')
  assert.equal(minimax.voice, 'ttv-1')
  assert.equal(minimax.minimaxBaseUrl, 'https://api.minimaxi.com')
})

test('studio resolves local model profiles without cloud credentials', () => {
  const localModelRuntime = { synthesize: async () => ({ audio: Buffer.alloc(0) }) }
  const studio = studioTtsConfig({
    cascade: { tts: {}, localModelRuntime },
  })
  const engine = studioEngineFor({
    provider: 'local-audiocpp',
    targetModel: 'qwen3-tts-customvoice-q8',
    voiceLocator: { type: 'preset-speaker', speaker: 'Vivian' },
  }, studio)
  assert.equal(engine.provider, 'local-audiocpp')
  assert.equal(engine.model, 'qwen3-tts-customvoice-q8')
  assert.equal(engine.voice, 'Vivian')
  assert.equal(engine.localModelRuntime, localModelRuntime)
})
