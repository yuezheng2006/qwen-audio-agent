import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digitalHumanMockEnabled } from '../src/realtime/digital-human-mock.js'

test('mock digital human stays off unless a flag is set', () => {
  assert.equal(digitalHumanMockEnabled(), false)
  assert.equal(digitalHumanMockEnabled({ search: '?digitalHuman=live' }), false)
  assert.equal(digitalHumanMockEnabled({ search: '?digitalHuman=mock' }), true)
  assert.equal(digitalHumanMockEnabled({ stored: 'mock' }), true)
  assert.equal(digitalHumanMockEnabled({ env: '1' }), true)
  assert.equal(digitalHumanMockEnabled({ env: 'mock' }), true)
  assert.equal(digitalHumanMockEnabled({ env: '0', search: '' }), false)
})
