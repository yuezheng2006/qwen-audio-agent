import test from 'node:test'
import assert from 'node:assert/strict'
import { LIBRARY_PERSONAS } from '../src/library-personas.js'

test('library starter personas have distinct tasks and explicit current-conversation boundaries', () => {
  assert.equal(LIBRARY_PERSONAS.length, 3)
  assert.equal(new Set(LIBRARY_PERSONAS.map(item => item.id)).size, 3)
  for (const item of LIBRARY_PERSONAS) {
    assert.ok(item.title && item.description && item.abilities.length)
    assert.match(item.instruction, /当前对话/)
    assert.match(item.instruction, /不修改全局人设/)
  }
  assert.match(LIBRARY_PERSONAS.find(item => item.id === 'activity-assistant').instruction, /只使用我明确给出的路径/)
  assert.match(LIBRARY_PERSONAS.find(item => item.id === 'source-researcher').instruction, /标明来源/)
})
