import assert from 'node:assert/strict'
import test from 'node:test'
import { CURATED_VOICE_REFERENCES, filterCuratedVoiceReferences } from '../src/voice-curated-catalog.js'

test('curated references include requested public figures without bundling audio', () => {
  assert.ok(['雷军', '刘强东', '马化腾', '张一鸣'].every(name => CURATED_VOICE_REFERENCES.some(item => item.name === name)))
  assert.ok(CURATED_VOICE_REFERENCES.every(item => item.source && !('sample' in item)))
})

test('curated references are searchable by name or style', () => {
  assert.equal(filterCuratedVoiceReferences('雷军')[0].name, '雷军')
  assert.equal(filterCuratedVoiceReferences('纪录片')[0].name, '沉稳播音男声')
})

test('curated references hide names that already have clones', () => {
  assert.deepEqual(
    filterCuratedVoiceReferences('', { hideNames: ['刘强东', '马化腾', '张一鸣'] }).map(item => item.name),
    ['雷军', '沉稳播音男声', '经典配音男声'],
  )
})
