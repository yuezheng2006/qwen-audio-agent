import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPresetCatalog } from '../src/voice/studio/preset-catalog.mjs'

const dir = fileURLToPath(new URL('../../config/voice-presets/', import.meta.url))

test('preset catalog lists four demo voices without absolute paths', () => {
  const catalog = loadPresetCatalog(dir)
  const items = catalog.list()
  assert.equal(items.length, 4)
  assert.ok(items.every(i => i.id && i.label && i.license === 'demo'))
  assert.ok(items.every(i => !('path' in i) && !('relativePath' in i)))
  const hit = catalog.list({ query: '沉稳' })
  assert.equal(hit[0].id, 'demo-calm-male')
})

test('missing preset catalog returns an empty catalog', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-presets-missing-'))
  try {
    const catalog = loadPresetCatalog(dir)
    assert.deepEqual(catalog.list(), [])
    assert.equal(catalog.get('missing'), null)
    assert.equal(catalog.resolveSamplePath('missing'), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('preset catalog preserves persona voice metadata without exposing sample paths', () => {
  const catalog = loadPresetCatalog(dir)
  const item = catalog.get('demo-story-male')
  assert.equal(item.personaId, 'fengge')
  assert.deepEqual(item.styleTags, ['纪实', '松弛', '叙事'])
  assert.equal(item.requiresUserSample, false)
  assert.deepEqual(catalog.get('demo-warm-female').memoryScopes, ['user', 'memory', 'conversation'])
  assert.ok(!('relativePath' in item))
})
