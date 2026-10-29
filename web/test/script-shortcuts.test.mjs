import test from 'node:test'
import assert from 'node:assert/strict'
import { SCRIPT_SHORTCUTS } from '../src/studio/script-shortcuts.js'

test('script shortcuts are short distinct samples', () => {
  assert.ok(SCRIPT_SHORTCUTS.length >= 4)
  const ids = new Set(SCRIPT_SHORTCUTS.map(item => item.id))
  const labels = new Set(SCRIPT_SHORTCUTS.map(item => item.label))
  assert.equal(ids.size, SCRIPT_SHORTCUTS.length)
  assert.equal(labels.size, SCRIPT_SHORTCUTS.length)
  for (const item of SCRIPT_SHORTCUTS) {
    assert.ok(item.text.trim().length > 8)
    assert.ok(item.text.length < 80)
  }
})
