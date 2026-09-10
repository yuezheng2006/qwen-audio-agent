import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'

// Dynamic imports follow process-local environment isolation: composition-root
// singletons must never open the developer's configuration or spawn real agents.
const directory = mkdtempSync(join(tmpdir(), 'lingora-voice-default-'))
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
  const profileDir = join(area, 'profiles')
  const app = createGatewayApplication({
    config: {
      ...config, cascade: config.cascade, voiceProfileDir: join(area, 'profiles'), port: 0, host: '127.0.0.1',
      identityMode: 'browser', authSecret: 'domain-http-test-secret-is-long-enough',
      domainLibraryEnabled: enabled,
      domainDocumentDirectory: join(area, 'documents'), domainIndexPath: join(area, 'index.json'),
      memoryAutoEnabled: false, memoryApiKey: '', memoryAuditPath: join(area, 'audit.jsonl'),
      reminderSchedulerEnabled: false, voiceStudioEnabled: true,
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
  return { app, request, area, profileDir }
}


const { createVoiceProfileStore } = await import('../src/voice/studio/profile-store.mjs')
const { startCascadeServer, stopCascadeServer } = await import('../src/voice/cascade/server.mjs')
const { default: WebSocket } = await import('ws')
const { parseEnv } = await import('node:util')
const { resolveCascadeTtsPluginConfig } = await import('../../shared/cascade-tts-plugins.mjs')

async function peer(t, url) {
  const ws = new WebSocket(url)
  t.after(() => ws.terminate())
  await once(ws, 'message')
  return async text => {
    const complete = new Promise(resolve => {
      const listener = raw => {
        const event = JSON.parse(raw)
        if (event.type === 'response.done') { ws.off('message', listener); resolve(event) }
      }
      ws.on('message', listener)
    })
    ws.send(JSON.stringify({ type: 'response.create', response: { cascade_mode: 'speak', content: text } }))
    return complete
  }
}

test('voice confirmation persists defaults and applies only to subsequent cascade connections', { timeout: 10000 }, async t => {
  const { request, profileDir } = await fixture(t)
  const store = createVoiceProfileStore({ dir: profileDir })
  const first = store.upsert('user_a', { provider: 'dashscope', remoteId: 'fixture-voice-one', label: '测试一', status: 'ready', targetModel: 'fixture-model-one' })
  const second = store.upsert('user_a', { provider: 'dashscope', remoteId: 'fixture-voice-two', label: '测试二', status: 'ready' })
  const third = store.upsert('user_a', { provider: 'minimax', remoteId: 'fixture-voice-three', label: '测试三', status: 'ready' })
  const spoken = []
  const initialVoice = config.cascade.tts.voice
  const url = await startCascadeServer({ cascadeConfig: config.cascade, log: () => {}, adapters: {
    createSynthesizer: settings => ({ start: async () => {}, sendText: text => spoken.push({ text, voice: settings.tts.voice, model: settings.tts.model, provider: settings.tts.provider }), finish: async () => {}, abort: () => {} }),
  } })
  t.after(() => stopCascadeServer())
  const old = await peer(t, url)
  const selected = await request('/api/voice/confirm', { method: 'POST', body: { profile_id: first.id, restart: false } })
  assert.equal(selected.status, 200)
  assert.equal(selected.body.applied_to, 'new_sessions')
  assert.equal(selected.body.reconnect_required, true)
  assert.equal(selected.body.realtime_provider, 'cascade')
  assert.equal(selected.body.voice_selection.voice, 'fixture-voice-one')
  const fresh = await peer(t, url)
  await old('旧连接')
  await fresh('新连接')
  assert.equal(spoken[0].voice, initialVoice)
  assert.equal(spoken[1].voice, 'fixture-voice-one')
  assert.equal(spoken[1].model, 'fixture-model-one')
  const next = await request('/api/voice/confirm', { method: 'POST', body: { profile_id: second.id, restart: false } })
  assert.equal(next.body.voice_selection.model, 'fixture-model-one', 'same provider must preserve the applied model, not a stale env model')
  const swapped = await request('/api/voice/confirm', { method: 'POST', body: { profile_id: third.id, restart: false } })
  assert.equal(swapped.body.voice_selection.provider, 'minimax')
  assert.equal(swapped.body.voice_selection.model, 'speech-02-turbo')
  const last = await peer(t, url)
  await last('新供应商')
  assert.deepEqual(spoken.at(-1), { text: '新供应商', voice: 'fixture-voice-three', model: 'speech-02-turbo', provider: 'minimax' })
  const saved = parseEnv(readFileSync(join(config.dataDirectory, 'config.env'), 'utf8'))
  assert.equal(saved.QWEN_AUDIO_REALTIME_PROVIDER, 'cascade')
  const reloaded = resolveCascadeTtsPluginConfig(saved)
  assert.equal(reloaded.voice, 'fixture-voice-three')
  assert.equal(reloaded.model, 'speech-02-turbo')
  const health = await request('/api/health')
  assert.equal(health.body.frontendMode, 'cascade')
  assert.equal(health.body.cascade.voice, 'fixture-voice-three')
  assert.equal(createVoiceProfileStore({ dir: profileDir }).get('user_a', first.id).status, 'confirmed')
})
