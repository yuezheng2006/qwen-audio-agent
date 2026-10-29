import assert from 'node:assert/strict'
import test from 'node:test'
import { loadLocalModelCatalog } from '../shared/local-models/catalog.mjs'

test('ships the four-family audio.cpp catalog with 21 verified GGUF variants', async () => {
  const catalog = await loadLocalModelCatalog()
  assert.equal(catalog.schema, 'qwen-audio-agent/local-model-catalog/v1')
  assert.equal(catalog.models.length, 21)
  assert.ok(catalog.models.every(model => model.format === 'gguf'))
  assert.ok(catalog.models.every(model => model.engine === 'audio.cpp'))
  assert.deepEqual(
    Object.fromEntries([...new Set(catalog.models.map(model => model.family))]
      .map(family => [family, catalog.models.filter(model => model.family === family).length])),
    { index_tts2: 6, voxcpm2: 3, omnivoice: 3, qwen3_tts: 9 },
  )
  assert.equal(catalog.engine.version, 'v0.7.4')
  assert.ok(Object.values(catalog.sources).every(source => source.startsWith('https://')))
  assert.ok(catalog.models.every(model => model.size > 0 && /^[a-f0-9]{64}$/.test(model.sha256)))
  assert.ok(catalog.models.every(model => model.license?.spdx))
  assert.equal(new Set(catalog.models.map(model => model.id)).size, 21)
})

test('rejects duplicate or unsafe catalog entries', async () => {
  const { validateCatalog } = await import('../shared/local-models/schema.mjs')
  assert.throws(() => validateCatalog({
    schema: 'qwen-audio-agent/local-model-catalog/v1',
    version: 1,
    models: [{ id: '../escape', format: 'gguf', engine: 'audio.cpp' }],
  }), { code: 'LOCAL_MODEL_CATALOG_INVALID' })
})

test('minimum runtime versions reject ambiguous catalog metadata', async () => {
  const { validateCatalog } = await import('../shared/local-models/schema.mjs')
  const catalog = await loadLocalModelCatalog()
  assert.equal(catalog.engine.minimum, 'v0.7.4')
  for (const value of ['v0.9', 'v0.9.1-rc1', 'latest']) {
    assert.throws(() => validateCatalog({ ...catalog, engine: { ...catalog.engine, minimum: value } }), { code: 'LOCAL_MODEL_CATALOG_INVALID' })
    assert.throws(() => validateCatalog({ ...catalog, models: [{ ...catalog.models[0], engineMinimum: value }] }), { code: 'LOCAL_MODEL_CATALOG_INVALID' })
  }
})
