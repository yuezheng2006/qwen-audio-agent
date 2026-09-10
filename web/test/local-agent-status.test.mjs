import test from 'node:test'
import assert from 'node:assert/strict'
import { localAgentStatus } from '../src/local-agent-status.js'

test('Gateway readiness does not imply backend readiness', () => {
  assert.equal(localAgentStatus({ ok: true }).ready, false)
  assert.equal(localAgentStatus({ backend: { kind: 'none', ok: true } }).ready, false)
  assert.equal(localAgentStatus({ backend: { kind: 'acp', ok: false, code: 'PROCESS_EXITED' } }).label, '进程已退出')
  assert.equal(localAgentStatus({ backend: { kind: 'acp', ok: true } }).ready, true)
})
