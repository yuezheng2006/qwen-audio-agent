import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveLocalModelPath } from '../shared/local-models/platform.mjs'

test('resolves model assets below the configured root and rejects traversal', () => {
  const root = '/tmp/qwa-local-models'
  assert.equal(resolveLocalModelPath(root, 'yovoice-q4_k_m'), `${root}/yovoice-q4_k_m/model.gguf`)
  assert.throws(() => resolveLocalModelPath(root, '../outside'), { code: 'LOCAL_MODEL_PATH_INVALID' })
  assert.throws(() => resolveLocalModelPath(root, 'a/b'), { code: 'LOCAL_MODEL_PATH_INVALID' })
})

test('uses platform-native local model storage including Linux XDG', async () => {
  const { defaultLocalModelRoot } = await import('../shared/local-models/platform.mjs')
  assert.equal(defaultLocalModelRoot({ home: '/home/user', os: 'linux', dataHome: '' }), '/home/user/.local/share/qwen-audio-agent/models')
  assert.equal(defaultLocalModelRoot({ home: '/home/user', os: 'linux', dataHome: '/data' }), '/data/qwen-audio-agent/models')
  assert.equal(defaultLocalModelRoot({ home: '/home/user', os: 'linux', dataHome: 'relative' }), '/home/user/.local/share/qwen-audio-agent/models')
  assert.equal(defaultLocalModelRoot({ home: '/Users/user', os: 'darwin', dataHome: '/data' }), '/Users/user/Library/Application Support/qwen-audio-agent/models')
})
