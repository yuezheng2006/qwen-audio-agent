import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import {
  AGENT_ICONS,
  agentIconName,
  backendsFromExecutables,
  isAllowedAgentProtocol,
  localAgentRoster,
  scannedAgentRoster,
} from '../src/local-agent-roster.js'

test('local agent roster is a catalog of allowed backends, not a display preset', () => {
  const roster = localAgentRoster()
  assert.equal(roster.at(-1).id, 'none')
  assert.equal(roster.some(item => item.id === 'qwen'), true)
  assert.equal(roster.some(item => item.id === 'cursor'), false)
  assert.equal(roster.every(item => item.common == null), true)
  assert.equal(isAllowedAgentProtocol('kimi'), true)
  assert.equal(isAllowedAgentProtocol('cursor'), false)
  assert.equal(isAllowedAgentProtocol('none'), true)
})

test('scanned agent roster shows installed runtimes and keeps a missing current value', () => {
  const roster = scannedAgentRoster({
    protocol: 'codebuddy',
    backends: [
      { id: 'codex', label: 'Codex', installed: true },
      { id: 'claude', label: 'Claude Code', installed: false },
      { id: 'hermes', label: 'Hermes', installed: true },
      { id: 'acp', label: 'ACP Agent', installed: true },
    ],
  })
  assert.deepEqual(roster.installed.map(item => item.id), ['codex', 'hermes'])
  assert.deepEqual(roster.current.map(item => item.id), ['codebuddy'])
  assert.equal(roster.none.id, 'none')
  assert.deepEqual(
    backendsFromExecutables({ claude: { installed: false }, codex: { installed: true } }),
    [
      { id: 'claude', label: 'Claude Code', installed: false },
      { id: 'codex', label: 'Codex', installed: true },
    ],
  )
})

test('each allowed backend maps to a Phosphor icon from the vendored set', () => {
  for (const item of localAgentRoster()) {
    assert.equal(typeof agentIconName(item.id), 'string')
    assert.notEqual(agentIconName(item.id), '')
  }
  assert.equal(AGENT_ICONS.claude, 'robot')
  assert.equal(AGENT_ICONS.codex, 'terminalWindow')
  assert.equal(agentIconName('none'), 'prohibit')
  assert.match(readFileSync(new URL('../src/LocalAgentStatusPanel.jsx', import.meta.url), 'utf8'), /localAgentStatus/)
})
