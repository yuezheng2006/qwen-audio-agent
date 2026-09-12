import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AUDIO_ADAPTER_API_VERSION,
  defineAudioAdapter,
  normalizeAudioCapabilities,
} from '../../shared/audio-adapter-contract.mjs'

test('audio adapter contract exposes stable capability metadata and lifecycle seams', async () => {
  const adapter = defineAudioAdapter({
    id: 'chatterbox-v3',
    kind: 'tts',
    capabilities: { languages: ['zh'], clone: true, stream: false },
    check: async () => ({ status: 'ready', detail: 'worker ready' }),
    synthesize: async ({ text }) => ({ audioRef: '/tmp/a.wav', durationMs: text.length * 100 }),
    preview: async () => ({ audioRef: '/tmp/preview.wav', durationMs: 1200, sampleRate: 24000 }),
    provenance: () => ({ model: 'Chatterbox Multilingual V3', license: 'model-card' }),
  })
  assert.equal(adapter.apiVersion, AUDIO_ADAPTER_API_VERSION)
  assert.equal(adapter.id, 'chatterbox-v3')
  assert.equal((await adapter.check()).status, 'ready')
  assert.equal((await adapter.synthesize({ text: '你好' })).durationMs, 200)
  assert.equal((await adapter.preview({ text: '试听' })).sampleRate, 24000)
  assert.equal(adapter.capabilities.clone, true)
  assert.equal(adapter.provenance().model, 'Chatterbox Multilingual V3')
})

test('audio capabilities normalize lists and default unsupported seams to false', () => {
  assert.deepEqual(normalizeAudioCapabilities({ languages: ['zh', 'zh', 3], clone: 1 }), {
    languages: ['zh', '3'],
    dialects: [],
    clone: true,
    design: false,
    edit: false,
    denoise: false,
    separation: false,
    paralinguistic: false,
    stream: false,
    longform: false,
  })
})

test('adapter definition rejects missing identity or required lifecycle methods', () => {
  assert.throws(() => defineAudioAdapter({ kind: 'tts' }), /id is required/)
  assert.throws(() => defineAudioAdapter({ id: 'x', kind: 'tts' }), /check function is required/)
  assert.throws(() => defineAudioAdapter({ id: 'x', kind: 'tts', check() {}, synthesize() {} }), /capabilities function or object is required/)
})
