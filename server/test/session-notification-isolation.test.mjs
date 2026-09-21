import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import WebSocket from 'ws'

const directory = mkdtempSync(join(tmpdir(), 'lingora-notification-isolation-'))
mkdirSync(join(directory, 'runtime'))
Object.assign(process.env, {
  QWAUDIO_CONFIG_DIR: join(directory, 'config'), QWAUDIO_DATA_DIR: join(directory, 'data'),
  QWEN_AUDIO_AGENT_RUNTIME_ROOT: join(directory, 'runtime'), AGENT_PROTOCOL: 'none',
  QWEN_AUDIO_WEB_SEARCH_PROVIDER: 'none', DASHSCOPE_API_KEY: '', QWEN_AUDIO_MEMORY_API_KEY: '',
})
const { attachTestGateway } = await import('./fixtures/gateway-runtime.mjs')
const { taskManager, taskSessionJournal } = await import('../src/task/task-manager.mjs')
const { conversationSync } = await import('../src/conversation/conversation-sync.mjs')
const { SessionConversationHistory } = await import('../src/app/session-conversation-history.mjs')
const { IdentityManager } = await import('../src/core/identity.mjs')
after(() => rmSync(directory, { recursive: true, force: true }))

async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail('Timed out waiting for isolated gateway condition')
}

test('real Gateway reconnect claims only its own session tasks and leaves new conversations empty', { timeout: 10000 }, async t => {
  const history = new SessionConversationHistory({ conversationSync, sessionJournal: taskSessionJournal })
  history.start()
  const old = taskManager.create({ ownerId: 'user_a', sessionId: 'original', objective: 'fixture import', runner: async () => '《隔离样本》已成功提取并存入资料库' })
  await until(() => taskManager.get(old.id, 'user_a')?.status === 'completed')
  const server = createServer()
  const identities = new IdentityManager({ secret: 'isolated-gateway-notification-secret-12345' })
  // Only the audio provider is replaced. Real Gateway transport, notification
  // leases, task completion and durable conversation projection run unchanged.
  const gateway = attachTestGateway(server, {
    identityManager: identities, memoryService: { list: () => [] }, notesStore: null,
    backendRuntime: null, backendAvailability: { snapshot: () => ({ configured: false, ok: false, known: true }) },
    respondAuthorization: async () => ({}), permissionPolicy: { resolveDecision: () => null, rememberDecision: () => {} },
    taskManager,
    conversationSync,
    realtimeFrontendFactory: ({ providerRegistry, providerName }) => ({
      ready: true, provider: providerRegistry.resolve(providerName),
      connect: async () => {}, close() {}, cancel() {}, updateAgentContext() {},
      present: async () => ({ responseId: 'isolated-result' }),
      speak: async () => ({ responseId: 'isolated-result' }),
    }),
  })
  const clients = []
  t.after(async () => {
    clients.forEach(client => client.ws.terminate())
    await gateway.close()
    await new Promise(resolve => server.close(resolve))
    await taskSessionJournal.flush()
    history.close()
  })
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  async function connect(owner, session) {
    const previous = clients.at(-1)?.ws
    if (previous && previous.readyState !== WebSocket.CLOSED) {
      previous.close()
      await once(previous, 'close')
    }
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/realtime?sessionId=${session}`, {
      headers: { cookie: `qwen_audio_agent_identity=${owner}.${identities.sign(owner)}` },
    })
    const events = []
    ws.on('message', raw => events.push(JSON.parse(String(raw))))
    clients.push({ ws, events })
    await once(ws, 'open')
    ws.send(JSON.stringify({ type: 'connect', inputEnabled: false, outputEnabled: true, voiceEnabled: true, clientType: 'web' }))
    await until(() => events.some(event => event.type === 'voice.ready')).catch(error => { throw new Error(JSON.stringify(events), { cause: error }) })
    return events
  }
  const fresh = await connect('user_a', 'fresh')
  assert.deepEqual(await history.messages({ ownerId: 'user_a', sessionId: 'fresh' }), [])
  assert.equal(taskManager.get(old.id, 'user_a').notificationStatus, 'pending')
  const foreign = await connect('user_b', 'original')
  assert.deepEqual(await history.messages({ ownerId: 'user_b', sessionId: 'original' }), [])
  assert.equal(taskManager.get(old.id, 'user_a').notificationStatus, 'pending')
  await connect('user_a', 'original')
  await until(() => conversationSync.frontendContext({ ownerId: 'user_a', sessionId: 'original' }).length === 1)
  assert.match((await history.messages({ ownerId: 'user_a', sessionId: 'original' }))[0].content, /隔离样本/)
  assert.deepEqual((await history.list({ ownerId: 'user_a' })).map(item => item.id), ['original'])
  assert.deepEqual(await history.list({ ownerId: 'user_b' }), [])
  // Disconnect before playback acknowledgement: lease returns to pending,
  // but reconnecting a different session still cannot steal or persist it.
  await connect('user_a', 'fresh-again')
  assert.equal(taskManager.get(old.id, 'user_a').notificationStatus, 'pending')
  assert.deepEqual(await history.messages({ ownerId: 'user_a', sessionId: 'fresh-again' }), [])
  await connect('user_a', 'original')
  assert.equal(taskManager.get(old.id, 'user_a').notificationStatus, 'delivering')
  assert.equal((await history.messages({ ownerId: 'user_a', sessionId: 'original' })).length, 1)
  assert.equal(fresh.some(event => JSON.stringify(event).includes('隔离样本')), false)
  assert.equal(foreign.some(event => JSON.stringify(event).includes('隔离样本')), false)
})
