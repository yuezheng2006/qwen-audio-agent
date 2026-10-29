import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LocalModelManager } from '../server/src/local-models/asset-manager.mjs'

test('imports, validates, removes, repairs, and reconciles managed assets', async t => {
  const root = await mkdtemp(join(tmpdir(), 'qwa-local-model-manager-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'source.gguf')
  fs.writeFileSync(source, 'model')
  const manager = new LocalModelManager({
    root,
    statePath: join(root, 'state.json'),
    catalog: {
      sources: { modelscope: 'https://example.test/{remotePath}' },
      models: [{
        id: 'demo',
        name: 'Demo',
        family: 'omnivoice',
        version: '1',
        precision: 'Q8',
        remotePath: 'demo.gguf',
        size: 5,
        sha256: '9372c470eeadd5ec731eaa5448a9a55f6f8d9b2076ae06985a4c47f08e5f71a9',
      }],
    },
  })
  const manifest = await manager.importAsset({ id: 'demo', sourcePath: source, size: 5 })
  assert.equal(manifest.status, 'ready')
  assert.equal((await manager.list())[0].state, 'ready')
  fs.rmSync(join(root, 'demo', 'model.gguf'))
  assert.equal((await manager.reconcile()).demo.status, 'missing')
  assert.equal((await manager.repair('demo')).status, 'ready')
  assert.equal((await manager.remove('demo')).status, 'removed')
  assert.equal((await manager.list())[0].state, 'not-installed')
  const reference = await manager.saveReference({
    mime: 'audio/wav',
    bytes: Buffer.from('RIFF'),
  })
  assert.match(reference.path, /references\/.+\.wav$/)
  assert.equal(fs.readFileSync(reference.path, 'utf8'), 'RIFF')
  await assert.rejects(manager.saveReference({ mime: 'text/plain', bytes: Buffer.from('no') }), /参考音频/)
})

test('installed selection preserves model minimum and falls back to the catalog minimum', async t => {
  const root = await mkdtemp(join(tmpdir(), 'qwa-model-minimum-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'source.gguf')
  fs.writeFileSync(source, 'model')
  const model = { id: 'demo', engineMinimum: 'v0.9.1', size: 5, sha256: '9372c470eeadd5ecd9c3c74c2b3cb633f8e2f2fad799250a0f70d652b6b825e4' }
  const manager = new LocalModelManager({ root, statePath: join(root, 'state.json'), catalog: { engine: { minimum: 'v0.7.4', version: 'v0.9.1' }, models: [model] } })
  await manager.importAsset({ id: 'demo', sourcePath: source, size: 5 })
  assert.equal((await manager.resolveInstalled('demo')).engineMinimum, 'v0.9.1')
  model.engineMinimum = 'v0.6.0'
  assert.equal((await manager.resolveInstalled('demo')).engineMinimum, 'v0.7.4')
  delete model.engineMinimum
  assert.equal((await manager.resolveInstalled('demo')).engineMinimum, 'v0.7.4')
})

test('ModelScope installation follows its explicit CDN but rejects other redirect hosts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'qwa-cdn-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = { id: 'demo', size: 5, remotePath: 'demo.gguf', sha256: '9372c470eeadd5ecd9c3c74c2b3cb633f8e2f2fad799250a0f70d652b6b825e4' }
  for (const [host, expected] of [['cdn-lfs-cn-1.modelscope.cn', 'installed'], ['untrusted.example', 'failed']]) {
    const calls = []
    const manager = new LocalModelManager({
      root: join(root, host), statePath: join(root, `${host}.json`),
      catalog: { sources: { modelscope: 'https://modelscope.cn/models/{remotePath}' }, models: [model] },
      fetchImpl: async url => {
        calls.push(new URL(url).hostname)
        return calls.length === 1 ? new Response(null, { status: 302, headers: { location: `https://${host}/file` } }) : new Response(Buffer.from('model'))
      },
    })
    await manager.install('demo')
    const operation = manager.operations.get('demo')
    await operation.promise
    assert.equal(operation.status, expected)
    assert.equal(calls.length, expected === 'installed' ? 2 : 1)
    if (expected === 'failed') assert.equal(operation.error.code, 'LOCAL_MODEL_SOURCE_NOT_ALLOWED')
  }
})
