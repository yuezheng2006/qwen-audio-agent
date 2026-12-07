import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { COVERAGE_STATUSES, FEATURE_ATOMS, coverageCounts, coverageRows, featureAtoms } from '../src/capability-matrix.js'

test('capability matrix lists devices, agent abilities and scenes once', () => {
  const rows = coverageRows()
  const ids = rows.map(item => item.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.includes('android'))
  assert.ok(ids.includes('linux'))
  assert.ok(ids.includes('wake'))
  assert.ok(ids.includes('playback'))
  assert.ok(ids.includes('podcast'))
  assert.ok(ids.includes('music'))
  for (const item of rows) assert.ok(COVERAGE_STATUSES[item.status])
  const playback = rows.find(item => item.id === 'playback')
  assert.equal(playback.status, 'partial')
  assert.match(playback.note, /不会自动/)
  const counts = coverageCounts()
  assert.equal(counts.ready + counts.partial + counts.missing, rows.length)
  assert.ok(counts.missing >= 1)
})

test('feature pages use the same atomic coverage as the matrix', () => {
  const features = {
    conversation: ['wake', 'talk', 'turn', 'memory'],
    translate: ['translate', 'playback'],
    podcast: ['podcast'],
    music: ['music'],
  }
  assert.deepEqual(FEATURE_ATOMS, features)
  const playback = featureAtoms('translate').find(item => item.id === 'playback')
  assert.equal(playback.status, 'partial')
  assert.match(playback.note, /不会自动/)
  assert.equal(featureAtoms('podcast')[0].status, 'ready')
  assert.equal(featureAtoms('music')[0].status, 'partial')
  assert.equal(featureAtoms('conversation').find(item => item.id === 'wake').status, 'partial')
  for (const feature of Object.keys(features)) {
    assert.equal(featureAtoms(feature).length, features[feature].length)
  }
  const pages = {
    '../src/ConversationAudioPanel.jsx': 'conversation',
    '../src/LiveTranslatePanel.jsx': 'translate',
    '../src/studio/PodcastPanel.jsx': 'podcast',
    '../src/SingingPanel.jsx': 'music',
  }
  for (const [file, feature] of Object.entries(pages)) {
    assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), new RegExp(`feature="${feature}"`))
  }
})
