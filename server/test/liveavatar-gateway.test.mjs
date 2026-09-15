import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import WebSocket from 'ws'
import { attachRealtimeGateway } from '../src/voice/realtime-gateway.mjs'
import { createLiveAvatarOutputFactory } from '../src/avatar/liveavatar-output.mjs'
import { GatewayClient } from '../../shared/gateway-client-sdk.mjs'
import { GatewayClientCapability as Capability } from '../../shared/gateway-client-protocol.mjs'

async function until(predicate) {
  for (let index = 0; index < 200; index += 1) {
    const result = predicate()
    if (result) return result
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error('Expected Gateway state was not reached')
}

async function harness(t, { avatarCapability = true } = {}) {
  const events = []
  const media = []
  let allocations = 0
  const stopped = []
  let frontend
  let emit
  class MediaSocket extends EventEmitter {
    readyState = 1
    bufferedAmount = 0
    constructor() {
      super()
      queueMicrotask(() => this.event({ type: 'session.state_updated', state: 'connected' }))
    }
    event(event) { this.emit('message', JSON.stringify(event)) }
    send(raw) { media.push(JSON.parse(raw)) }
    terminate() { this.readyState = 3; this.emit('close') }
  }
  let socket
  const factory = createLiveAvatarOutputFactory({ apiKey: 'server-secret', avatarId: 'avatar', sandbox: true, maxSessionSeconds: 60 }, {
    api: {
      createToken: async () => { allocations += 1; return { session_id: 'avatar-session', session_token: 'secret-session-token' } },
      start: async () => ({ livekit_url: 'wss://livekit.example', livekit_client_token: 'browser-token', ws_url: 'wss://private.example' }),
      stop: async id => stopped.push(id),
    },
    createSocket: () => { socket = new MediaSocket(); return socket },
  })
  const server = createServer()
  const gateway = attachRealtimeGateway(server, {
    identityManager: { resolveUpgrade: () => ({ ownerId: 'avatar-test-owner' }) },
    memoryService: { list: () => [] }, notesStore: null, backendRuntime: null,
    backendAvailability: { snapshot: () => ({ configured: false, ok: false, known: true }) },
    respondAuthorization: async () => ({}),
    permissionPolicy: { resolveDecision: () => null, rememberDecision: () => {} },
    avatarOutputFactory: factory,
    realtimeFrontendFactory: options => {
      const provider = options.providerRegistry.resolve(options.providerName)
      emit = options.onEvent
      frontend = {
        provider, capabilities: provider.capabilities, ready: false,
        connect: async () => { frontend.ready = true }, close: () => { frontend.ready = false },
        appendAudio: () => {}, cancel: () => {}, updateAgentContext: () => {},
        ensureResponse: async () => {}, injectContext: async () => {}, whenIdle: async () => {},
        injectDelivery: async () => ({ completed: true }), sendUserInput: async () => ({}),
      }
      return frontend
    },
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const client = new GatewayClient({
    url: `ws://127.0.0.1:${server.address().port}/api/realtime?sessionId=avatar-test`,
    createSocket: url => new WebSocket(url), reconnect: false,
    capabilities: [Capability.INPUT_AUDIO, Capability.PLAYBACK_RECEIPTS, ...(avatarCapability ? [Capability.AVATAR_OUTPUT] : [])],
    configure: () => ({ inputEnabled: true, outputEnabled: true, textOnly: false, voiceEnabled: true }),
    onEvent: event => events.push(event),
  })
  client.start()
  t.after(async () => {
    client.stop()
    await gateway.close()
    await new Promise(resolve => server.close(resolve))
  })
  await until(() => events.find(event => event.type === 'voice.ready'))
  return { client, events, media, stopped, gateway, get socket() { return socket }, get allocations() { return allocations }, emit: event => emit(event) }
}

test('Gateway negotiates avatar output, routes provider audio, handles interruption and falls back on stop', async t => {
  const h = await harness(t)
  assert.equal(h.client.supports(Capability.AVATAR_OUTPUT), true)
  assert.equal(h.allocations, 0)
  h.client.send({ type: 'avatar.start' })
  await until(() => h.events.find(event => event.type === 'avatar.state' && event.state === 'ready'))
  h.client.send({ type: 'avatar.ready', sessionId: 'stale-session' })
  h.client.send({ type: 'avatar.ready', sessionId: 'avatar-session' })
  await until(() => h.events.find(event => event.type === 'avatar.state' && event.state === 'active'))
  const pcm = Buffer.alloc(4800, 12).toString('base64')
  const reply = id => {
    h.emit({ type: 'response.created', response: { id } })
    h.emit({ type: 'response.audio.delta', response_id: id, delta: pcm })
  }
  reply('avatar-response')
  const speak = await until(() => h.media.find(event => event.type === 'agent.speak'))
  assert.equal(speak.audio, pcm)
  assert.equal(h.events.some(event => event.type === 'audio.delta'), false)
  h.socket.event({ type: 'agent.speak_started', source_event_id: speak.event_id })
  await until(() => h.events.find(event => event.type === 'voice.state' && event.state === 'speaking'))
  h.emit({ type: 'response.done', response: { id: 'avatar-response', status: 'completed', output: [] } })
  assert.equal(h.media.at(-1).type, 'agent.speak_end')
  h.socket.event({ type: 'agent.speak_ended', source_event_id: speak.event_id })
  reply('interrupted-response')
  const interruptedSpeak = h.media.at(-1)
  h.socket.event({ type: 'agent.speak_started', source_event_id: interruptedSpeak.event_id })
  h.client.send({ type: 'interrupt' })
  await until(() => h.events.find(event => event.type === 'response.interrupted'))
  assert.equal(h.media.at(-1).type, 'agent.interrupt')
  const count = h.media.length
  h.emit({ type: 'response.audio.delta', response_id: 'interrupted-response', delta: pcm })
  assert.equal(h.media.length, count)
  h.client.send({ type: 'avatar.stop' })
  await until(() => h.stopped.length === 1)
  reply('local-response')
  const local = await until(() => h.events.find(event => event.type === 'audio.delta' && event.responseId === 'local-response'))
  assert.equal(local.audio, pcm)
  assert.doesNotMatch(JSON.stringify(h.events), /server-secret|secret-session-token|private\.example/)
})

test('avatar commands require negotiated capability before allocating a cloud session', async t => {
  const h = await harness(t, { avatarCapability: false })
  h.client.send({ type: 'avatar.start' })
  const error = await until(() => h.events.find(event => event.error?.code === 'capability_not_negotiated'))
  assert.ok(error.request_event_id)
  assert.equal(h.allocations, 0)
})

test('Gateway shutdown waits for upstream avatar cleanup', async t => {
  const h = await harness(t)
  h.client.send({ type: 'avatar.start' })
  await until(() => h.events.find(event => event.type === 'avatar.state' && event.state === 'ready'))
  await h.gateway.close()
  assert.deepEqual(h.stopped, ['avatar-session'])
})
