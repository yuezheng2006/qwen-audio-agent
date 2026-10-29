import test from 'node:test'
import assert from 'node:assert/strict'
import { groupLocalModels } from '../src/local-model-groups.js'
const models = [
  { id: 'a-q8', family: 'a', name: 'Model A', status: 'not-installed' },
  { id: 'a-f16', family: 'a', name: 'Model A', status: 'ready' },
  { id: 'b-q8', family: 'b', name: 'Model B', status: 'not-installed' },
]
test('variant grouping preserves every model and prefers an installed variant', () => {
  const groups = groupLocalModels(models)
  assert.equal(groups.length, 2)
  assert.deepEqual(groups[0].variants.map(model => model.id), ['a-q8', 'a-f16'])
  assert.equal(groups[0].model.id, 'a-f16')
})
test('explicit variant selection wins; filtered-out choices fall back to a visible variant', () => {
  assert.equal(groupLocalModels(models, { 'a:Model A': 'a-q8' })[0].model.id, 'a-q8')
  assert.equal(groupLocalModels(models.slice(1), { 'a:Model A': 'a-q8' })[0].model.id, 'a-f16')
})
test('active downloads remain discoverable and different families do not merge', () => {
  const groups = groupLocalModels([...models, { id: 'a-active', family: 'a', name: 'Model A', status: 'downloading' }, { id: 'c', family: 'c', name: 'Model A' }])
  assert.equal(groups[0].model.id, 'a-active')
  assert.equal(groups.length, 3)
})
