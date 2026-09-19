import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyEnvironmentServices,
  applyEnvironmentAgent,
  environmentServiceFlags,
  registerEnvironmentRoutes,
} from '../src/app/environment-routes.mjs'

function listen(app) {
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((done, fail) => server.close(error => error ? fail(error) : done())),
      })
    })
  })
}

test('environment service flags never echo secrets', () => {
  const flags = environmentServiceFlags({
    DASHSCOPE_API_KEY: 'sk-live',
    FISH_API_KEY: '',
    OPENAI_API_KEY: 'sk-openai',
    LIVEAVATAR_API_KEY: 'la-secret',
  })
  assert.equal(flags.DASHSCOPE_API_KEY, true)
  assert.equal(flags.FISH_API_KEY, false)
  assert.equal(flags.OPENAI_API_KEY, true)
  assert.equal(flags.LIVEAVATAR_API_KEY, true)
  assert.equal(JSON.stringify(flags).includes('sk-live'), false)
  assert.equal(JSON.stringify(flags).includes('sk-openai'), false)
  assert.equal(JSON.stringify(flags).includes('la-secret'), false)
  assert.equal(flags.SINGING_ACE_API_KEY, false)
})

test('environment routes save keys to config.env and live process env', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lingora-env-'))
  const config = { dataDirectory: dir, dashscopeApiKey: '' }
  const env = {}
  const original = process.env.DASHSCOPE_API_KEY
  delete process.env.DASHSCOPE_API_KEY
  const app = express()
  app.use(express.json())
  registerEnvironmentRoutes(app, { config })
  const http = await listen(app)
  try {
    const empty = await fetch(`${http.url}/api/environment/services`).then(response => response.json())
    assert.equal(empty.services.DASHSCOPE_API_KEY, false)
    const saved = await fetch(`${http.url}/api/environment/services`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ DASHSCOPE_API_KEY: 'sk-browser' }),
    }).then(response => response.json())
    assert.equal(saved.saved, true)
    assert.equal(saved.services.DASHSCOPE_API_KEY, true)
    assert.equal(process.env.DASHSCOPE_API_KEY, 'sk-browser')
    assert.equal(config.dashscopeApiKey, 'sk-browser')
    assert.match(readFileSync(join(dir, 'config.env'), 'utf8'), /DASHSCOPE_API_KEY=/)
    assert.equal(readFileSync(join(dir, 'config.env'), 'utf8').includes('sk-browser'), true)
    assert.deepEqual(applyEnvironmentServices({ MINIMAX_API_KEY: 'mm' }, { env }).MINIMAX_API_KEY, true)
    assert.equal(env.MINIMAX_API_KEY, 'mm')
  } finally {
    await http.close()
    if (original === undefined) delete process.env.DASHSCOPE_API_KEY
    else process.env.DASHSCOPE_API_KEY = original
  }
})

test('environment agent roster can switch catalog backends', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lingora-agent-'))
  const config = { dataDirectory: dir, agentProtocol: 'claude' }
  const env = { AGENT_PROTOCOL: 'claude' }
  const inspect = () => ({
    backends: [
      { id: 'claude', label: 'Claude Code', ready: true },
      { id: 'codex', label: 'Codex', ready: true },
      { id: 'opencode', label: 'OpenCode', ready: false },
      { id: 'kimi', label: 'Kimi Code', ready: false },
    ],
  })
  let reset = 0
  const switched = await applyEnvironmentAgent('kimi', {
    config,
    env,
    reset: async () => { reset += 1 },
    inspect,
  })
  assert.equal(switched.protocol, 'kimi')
  assert.equal(config.agentProtocol, 'kimi')
  assert.equal(env.AGENT_PROTOCOL, 'kimi')
  assert.equal(reset, 1)
  assert.equal(switched.restartRequired, false)
  assert.equal(switched.backends.some(item => item.id === 'claude' && item.installed), true)
  assert.equal(switched.backends.some(item => item.id === 'opencode' && item.installed), false)
  const managed = await applyEnvironmentAgent('opencode', { config, env, reset: async () => {}, inspect })
  assert.equal(managed.restartRequired, true)

  const originalProtocol = process.env.AGENT_PROTOCOL
  const app = express()
  app.use(express.json())
  registerEnvironmentRoutes(app, {
    config: { dataDirectory: dir, agentProtocol: 'kimi' },
    inspectBackends: inspect,
  })
  const http = await listen(app)
  try {
    const listed = await fetch(`${http.url}/api/environment/agent`).then(response => response.json())
    assert.equal(listed.protocol, 'kimi')
    assert.deepEqual(listed.backends.filter(item => item.installed).map(item => item.id), ['claude', 'codex'])
    const saved = await fetch(`${http.url}/api/environment/agent`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: 'codex' }),
    }).then(async response => ({ status: response.status, body: await response.json() }))
    assert.equal(saved.status, 200)
    assert.equal(saved.body.protocol, 'codex')
    assert.match(readFileSync(join(dir, 'config.env'), 'utf8'), /AGENT_PROTOCOL="?codex"?/)
    const rejected = await fetch(`${http.url}/api/environment/agent`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: 'cursor' }),
    }).then(response => response.status)
    assert.equal(rejected, 400)
  } finally {
    await http.close()
    if (originalProtocol === undefined) delete process.env.AGENT_PROTOCOL
    else process.env.AGENT_PROTOCOL = originalProtocol
  }
})
