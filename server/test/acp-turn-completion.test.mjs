import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCompletedAcpTurn } from '../src/backend/adapters/acp/backend-adapter.mjs'

test('a denied write that ends the turn is not reported as a failed task', () => {
  const result = {
    content: 'The write was not made.',
    response: { stopReason: 'end_turn' },
  }
  assert.equal(assertCompletedAcpTurn(result), result)
})

test('an unknown stop reason still fails the turn', () => {
  assert.throws(
    () => assertCompletedAcpTurn({
      content: '[ede_diagnostic] stop_reason=tool_use',
      response: { stopReason: 'tool_use' },
    }),
    /未知的终止原因 tool_use/,
  )
})
