import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'

// Dynamic imports follow process-local environment isolation: composition-root
// singletons must never open the developer's configuration or spawn real agents.
const directory = mkdtempSync(join(tmpdir(), 'lingora-conversation-http-'))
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
  const { SessionJournalRegistry } = await import('../src/session/session-journal-registry.mjs')
  const { ConversationSync } = await import('../src/conversation/conversation-sync.mjs')
  const journal = new SessionJournalRegistry({ directory: join(area, 'sessions') })
  const sync = new ConversationSync()
  const app = createGatewayApplication({
    sessionJournal: journal, conversationSync: sync,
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
  return { app, request, area, sync, journal }
}


test('conversation HTTP lists reenters deletes and isolates persisted owner history', async t => {
  const { app, request, sync, journal } = await fixture(t)
  sync.record({ ownerId: 'user_a', sessionId: 'chat-one', id: 'one', role: 'user', source: 'text-user', content: '第一场对话' })
  sync.record({ ownerId: 'user_b', sessionId: 'chat-one', id: 'other', role: 'user', source: 'text-user', content: '乙的第一场' })
  await journal.flush()
  const listing = await request('/api/conversations')
  assert.equal(listing.status, 200)
  assert.deepEqual(listing.body.conversations.map(item => item.id), ['chat-one'])
  assert.equal(listing.body.conversations[0].messageCount, 1)
  assert.equal((await request('/api/conversations/chat-one/messages')).body.messages[0].content, '第一场对话')
  assert.equal((await request('/api/conversations/chat-one/messages', { owner: 'user_b' })).body.messages[0].content, '乙的第一场')
  assert.equal((await request('/api/conversations/chat-one', { method: 'DELETE', owner: 'user_c' })).status, 404)
  const originalList = app.services.taskManager.list.bind(app.services.taskManager)
  app.services.taskManager.list = filter => filter.ownerId === 'user_a' && filter.sessionId === 'chat-one' ? [{ id: 'busy', status: 'running' }] : originalList(filter)
  assert.equal((await request('/api/conversations/chat-one', { method: 'DELETE' })).status, 409)
  app.services.taskManager.list = originalList
  const deleted = await request('/api/conversations/chat-one', { method: 'DELETE' })
  assert.deepEqual(deleted, { status: 200, body: { deleted: true, id: 'chat-one', scope: 'conversation_history' } })
  assert.equal((await request('/api/conversations/chat-one/messages')).status, 410)
  sync.record({ ownerId: 'user_a', sessionId: 'chat-one', id: 'late', role: 'assistant', source: 'realtime-direct', content: '迟到结果' })
  assert.deepEqual((await request('/api/conversations')).body.conversations, [])
  assert.equal((await request('/api/conversations', { owner: 'user_b' })).body.conversations.length, 1)
  const { SessionConversationHistory } = await import('../src/app/session-conversation-history.mjs')
  const { ConversationSync } = await import('../src/conversation/conversation-sync.mjs')
  const { SessionJournalRegistry } = await import('../src/session/session-journal-registry.mjs')
  const restarted = new SessionConversationHistory({ conversationSync: new ConversationSync(), sessionJournal: new SessionJournalRegistry({ directory: journal.directory }) })
  restarted.start()
  assert.deepEqual(await restarted.list({ ownerId: 'user_a' }), [])
  assert.deepEqual(await restarted.messages({ ownerId: 'user_a', sessionId: 'chat-one' }), [])
  assert.equal((await restarted.list({ ownerId: 'user_b' })).length, 1)
  restarted.close()
})
