import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureGatewayBackendSkills } from '../../shared/skill-library.mjs'

test('desktop startup inspects missing skills without spawning an installer and can listen offline', async t => {
  const homeDirectory = mkdtempSync(join(tmpdir(), 'lingora-startup-skills-'))
  t.after(() => rmSync(homeDirectory, { recursive: true, force: true }))
  mkdirSync(join(homeDirectory, '.agents'), { recursive: true })
  const lock = join(homeDirectory, '.agents', '.skill-lock.json')
  const original = JSON.stringify({ skills: { unavailable: { source: 'offline/repository' } } })
  writeFileSync(lock, original)
  let spawnCalls = 0
  const result = ensureGatewayBackendSkills({
    env: { AGENT_PROTOCOL: 'claude', QWEN_AUDIO_AGENT_DESKTOP: '1' },
    homeDirectory,
    spawn: () => { spawnCalls++; throw new Error('network installer must not run') },
  })
  assert.equal(result.reason, 'installation-deferred')
  assert.deepEqual(result.missing, ['unavailable'])
  assert.equal(spawnCalls, 0)
  assert.equal(readFileSync(lock, 'utf8'), original)
  const server = createServer((_req, res) => res.end('ready'))
  t.after(() => new Promise(resolve => server.close(resolve)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const response = await fetch(`http://127.0.0.1:${server.address().port}`)
  assert.equal(await response.text(), 'ready')
})

test('CLI startup retains its existing skill backfill behavior without the desktop marker', t => {
  const homeDirectory = mkdtempSync(join(tmpdir(), 'lingora-cli-skills-'))
  t.after(() => rmSync(homeDirectory, { recursive: true, force: true }))
  mkdirSync(join(homeDirectory, '.agents'), { recursive: true })
  writeFileSync(join(homeDirectory, '.agents', '.skill-lock.json'), JSON.stringify({ skills: { missing: { source: 'owner/repository' } } }))
  const calls = []
  const result = ensureGatewayBackendSkills({
    env: { AGENT_PROTOCOL: 'claude' }, homeDirectory,
    spawn: args => { calls.push(args); return { status: 0, stdout: '', stderr: '' } },
  })
  assert.equal(result.refreshed, true)
  assert.equal(calls.length, 1)
})
