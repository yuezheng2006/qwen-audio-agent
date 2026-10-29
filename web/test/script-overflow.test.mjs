import test from 'node:test'
import assert from 'node:assert/strict'
import { scriptEditorOverflow } from '../src/studio/script-overflow.js'

test('a short manuscript does not show a script scrollbar', () => {
  assert.equal(scriptEditorOverflow(408, 408), 'hidden')
  assert.equal(scriptEditorOverflow(409, 408), 'hidden')
})

test('a manuscript taller than the editor scrolls', () => {
  assert.equal(scriptEditorOverflow(1172, 408), 'auto')
})
