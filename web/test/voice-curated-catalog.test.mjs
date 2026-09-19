import assert from 'node:assert/strict'
import test from 'node:test'
import { CURATED_VOICE_REFERENCES, filterCuratedVoiceReferences } from '../src/voice-curated-catalog.js'

test('curated fallback keeps 雷军 without bundling audio', () => {
  assert.deepEqual(CURATED_VOICE_REFERENCES.map(item => item.name), ['雷军'])
  assert.ok(CURATED_VOICE_REFERENCES.every(item => item.source && !('sample' in item)))
})

test('curated references are searchable by name or style', () => {
  assert.equal(filterCuratedVoiceReferences('雷军')[0].name, '雷军')
  assert.equal(filterCuratedVoiceReferences('纪录片').length, 0)
})

test('curated 雷军 hides when a local clone is already listed', () => {
  assert.deepEqual(
    filterCuratedVoiceReferences('', { hideNames: ['刘强东', '马化腾', '张一鸣'] }).map(item => item.name),
    ['雷军'],
  )
  assert.deepEqual(
    filterCuratedVoiceReferences('', { hideNames: ['雷军'] }).map(item => item.name),
    [],
  )
})
