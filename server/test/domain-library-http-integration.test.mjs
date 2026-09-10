import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'

// Dynamic imports follow process-local environment isolation: composition-root
// singletons must never open the developer's configuration or spawn real agents.
const directory = mkdtempSync(join(tmpdir(), 'lingora-domain-http-'))
const runtimeRoot = join(directory, 'runtime')
mkdirSync(runtimeRoot)
Object.assign(process.env, {
  QWAUDIO_CONFIG_DIR: join(directory, 'config'),
  QWAUDIO_DATA_DIR: join(directory, 'data'),
  QWEN_AUDIO_AGENT_RUNTIME_ROOT: runtimeRoot,
  QWEN_AUDIO_AGENT_DESKTOP: '1',
  QWEN_AUDIO_DOMAIN_LIBRARY: '',
  AGENT_PROTOCOL: 'none',
  QWEN_AUDIO_WEB_SEARCH_PROVIDER: 'none',
  DASHSCOPE_API_KEY: '',
  QWEN_AUDIO_MEMORY_API_KEY: '',
})
const { createGatewayApplication } = await import('../src/app/gateway-application.mjs')
const { config } = await import('../src/core/config.mjs')
const { IdentityManager } = await import('../src/core/identity.mjs')
after(() => rmSync(directory, { recursive: true, force: true }))

function disabledBackend() {
  return {
    enabled: false,
    describe: () => ({ configured: false, enabled: false, protocol: 'none', label: 'Isolated test', capabilities: {} }),
    start: async () => ({ ok: false, configured: false }),
    health: async () => ({ ok: false, configured: false }),
    submit: async () => { throw new Error('Real backends forbidden in this fixture') },
    status: async () => null,
    cancel: async () => ({ state: 'not_found' }),
    respondAuthorization: async () => ({ state: 'not_found' }),
    respondInput: async () => ({ state: 'not_found' }),
    subscribe: () => () => {}, close: async () => {},
    canRecoverDelegatedWork: () => false, recoverDelegatedWork: async () => null,
  }
}

async function fixture(t, enabled = config.domainLibraryEnabled) {
  const area = mkdtempSync(join(directory, 'case-'))
  const app = createGatewayApplication({
    config: {
      ...config, port: 0, host: '127.0.0.1',
      identityMode: 'browser', authSecret: 'domain-http-test-secret-is-long-enough',
      domainLibraryEnabled: enabled,
      domainDocumentDirectory: join(area, 'documents'), domainIndexPath: join(area, 'index.json'),
      memoryAutoEnabled: false, memoryApiKey: '', memoryAuditPath: join(area, 'audit.jsonl'),
      reminderSchedulerEnabled: false, voiceStudioEnabled: false,
      webSearchProvider: 'none', webSearchMcpUrl: '',
    },
    parentPort: null, autoStart: false, agent: disabledBackend(),
    frontendMcp: null, frontendOpenApi: null,
  })
  t.after(async () => { app.server.closeAllConnections(); await app.close() })
  app.start()
  if (!app.server.listening) await once(app.server, 'listening')
  const base = `http://127.0.0.1:${app.server.address().port}`
  const identities = new IdentityManager({ secret: 'domain-http-test-secret-is-long-enough' })
  const request = async (path, { method = 'GET', body, owner = 'user_a' } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie: `qwen_audio_agent_identity=${owner}.${identities.sign(owner)}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, body: await response.json() }
  }
  return { app, request, area }
}

test('desktop domain HTTP imports lists retrieves and removes documents without a model', async t => {
  assert.equal(config.domainLibraryEnabled, true, 'desktop default must reach the actual config composition')
  const { app, request, area } = await fixture(t)
  assert.equal(app.services.domainSummariser, null)
  assert.deepEqual(await request('/api/domain'), { status: 200, body: { documents: [] } })
  const source = join(area, '朗读会资料.md')
  const original = '# 朗读会资料\n\n只属于甲用户的秘密正文，不应塞进前台摘要。\n'
  writeFileSync(source, original)
  const imported = await request('/api/domain/import', { method: 'POST', body: { path: source, ownerId: 'user_b' } })
  assert.equal(imported.status, 200)
  const id = imported.body.document.id
  assert.ok(id)
  const listed = await request('/api/domain')
  assert.deepEqual(listed.body.documents.map(entry => entry.id), [id])
  assert.deepEqual((await request('/api/domain', { owner: 'user_b' })).body.documents, [])
  const stored = app.services.domainLibrary.get('user_a', id)
  assert.equal(readFileSync(stored.path, 'utf8'), original)
  assert.equal(app.services.domainLibrary.get('user_b', id), null)
  const knowledge = app.services.frontendKnowledge
  const result = await knowledge.search('朗读会', { ownerId: 'user_a' })
  assert.equal(result.results.length, 1)
  assert.match(result.results[0].content, /spawn_thinking/)
  assert.equal(result.results[0].source.locator, stored.path)
  assert.doesNotMatch(result.results[0].content, /秘密正文/)
  assert.deepEqual((await knowledge.search('朗读会', { ownerId: 'user_b' })).results, [])
  assert.equal((await request(`/api/domain/${id}`, { method: 'DELETE', owner: 'user_b' })).status, 404)
  assert.ok(existsSync(stored.path))
  assert.equal((await request(`/api/domain/${id}`, { method: 'DELETE' })).status, 200)
  assert.equal(existsSync(stored.path), false)
  assert.equal(readFileSync(source, 'utf8'), original, 'deletion must preserve the imported source')
  assert.deepEqual((await request('/api/domain')).body.documents, [])
  assert.deepEqual((await knowledge.search('朗读会', { ownerId: 'user_a' })).results, [])
})

test('explicitly disabled domain library stays unavailable over HTTP', async t => {
  const { request } = await fixture(t, false)
  for (const [path, method, body] of [['/api/domain', 'GET'], ['/api/domain/import', 'POST', { path: '/never-read.txt' }], ['/api/domain/missing', 'DELETE']]) {
    assert.deepEqual(await request(path, { method, body }), { status: 404, body: { error: 'domain_library_disabled' } })
  }
})
