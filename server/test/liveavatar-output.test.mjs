import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { LiveAvatarOutput, createLiveAvatarOutputFactory } from '../src/avatar/liveavatar-output.mjs'
import { LiveAvatarApi } from '../src/avatar/liveavatar-api.mjs'
import { resolveLiveAvatarConfig } from '../src/avatar/config.mjs'
import { AvatarPcmStream } from '../src/avatar/pcm-stream.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
const audio = (count = 2400) => Buffer.alloc(count * 2, 12).toString('base64')
const delta = (id = 'reply-1', data = audio(), sampleRate = 24000) => ({
  type: 'audio.delta', responseId: id, audio: data, sampleRate,
})

class MediaSocket extends EventEmitter {
  readyState = 1
  bufferedAmount = 0
  sent = []
  send(raw) { this.sent.push(JSON.parse(raw)) }
  terminate() { this.readyState = 3; this.emit('close') }
  event(event) { this.emit('message', Buffer.from(JSON.stringify(event))) }
}

function harness(t, options = {}) {
  const socket = new MediaSocket()
  const sent = []
  const receipts = []
  const stopped = []
  const api = {
    createToken: async () => ({ session_id: 'session-1', session_token: 'private-jwt' }),
    start: async () => ({ livekit_url: 'wss://room.example', livekit_client_token: 'subscriber-token', ws_url: 'wss://private-media.example' }),
    stop: async id => { stopped.push(id) },
    ...options.api,
  }
  const output = new LiveAvatarOutput({
    config: { sandbox: true, maxSessionSeconds: 60 }, api,
    send: event => sent.push(event),
    onPlayback: (...args) => receipts.push(args),
    createSocket: () => socket,
    readyTimeoutMs: 1000,
    ...options,
    api,
  })
  t.after(() => output.close())
  const ready = async () => {
    const starting = output.start()
    await tick()
    socket.event({ type: 'session.state_updated', state: 'connected' })
    await starting
  }
  return { output, socket, sent, receipts, stopped, ready }
}

test('configuration defaults to sandbox and never configures an output without a key', () => {
  const config = resolveLiveAvatarConfig({})
  assert.equal(config.sandbox, true)
  assert.equal(config.maxSessionSeconds, 60)
  assert.equal(config.idleSeconds, 20)
  assert.equal(createLiveAvatarOutputFactory(config), null)
  assert.equal(createLiveAvatarOutputFactory(resolveLiveAvatarConfig({ LIVEAVATAR_API_KEY: 'key', LIVEAVATAR_SANDBOX: 'false' })), null)
  const production = resolveLiveAvatarConfig({ LIVEAVATAR_SANDBOX: 'false', LIVEAVATAR_AVATAR_ID: 'custom', LIVEAVATAR_MAX_SESSION_SECONDS: '9999' })
  assert.equal(production.avatarId, 'custom')
  assert.equal(production.maxSessionSeconds, 3600)
  assert.equal(production.idleSeconds, 60)
  assert.equal(resolveLiveAvatarConfig({ LIVEAVATAR_IDLE_SECONDS: '1' }).idleSeconds, 5)
  assert.equal(resolveLiveAvatarConfig({
    LIVEAVATAR_SANDBOX: 'false', LIVEAVATAR_AVATAR_ID: 'custom', LIVEAVATAR_IDLE_SECONDS: '999',
  }).idleSeconds, 300)
})

test('REST creates a bare LITE session and does not surface upstream secrets', async () => {
  const calls = []
  const api = new LiveAvatarApi({ apiKey: 'private-api-key', avatarId: 'avatar', sandbox: true, maxSessionSeconds: 60 }, {
    fetchImpl: async (url, request) => {
      calls.push({ url, ...request, body: JSON.parse(request.body) })
      return { ok: true, json: async () => ({ data: { session_id: 'session' } }) }
    },
  })
  await api.createToken()
  assert.deepEqual(calls[0].body, { mode: 'LITE', avatar_id: 'avatar', is_sandbox: true, max_session_duration: 60 })
  assert.equal(calls[0].headers['X-API-KEY'], 'private-api-key')
  await api.start('jwt')
  assert.deepEqual(calls[1].body, {})
  assert.equal(calls[1].headers.Authorization, 'Bearer jwt')
  api.fetch = async () => ({ ok: false, status: 401, text: async () => 'private-api-key' })
  await assert.rejects(api.createToken(), error => !error.message.includes('private-api-key'))
})

test('waits for both media readiness and the matching browser session before routing audio', async t => {
  const h = harness(t)
  const starting = h.output.start()
  await tick()
  assert.equal(h.sent.at(-1).state, 'connecting')
  assert.equal(h.output.handle(delta()), false)
  assert.equal(h.output.activate('session-1'), false)
  h.socket.event({ type: 'session.state_updated', state: 'connected' })
  await starting
  assert.equal(h.sent.at(-1).state, 'ready')
  assert.equal(h.output.handle(delta()), false)
  assert.equal(h.output.activate('old-session'), false)
  assert.equal(h.output.activate('session-1'), true)
  assert.equal(h.output.activate('session-1'), false)
  assert.equal(h.output.handle(delta()), true)
  const publicEvents = JSON.stringify(h.sent)
  assert.doesNotMatch(publicEvents, /private-jwt|private-media/)
})

test('streams chunks unchanged, seals each response and correlates media receipts', async t => {
  const h = harness(t)
  await h.ready()
  h.output.activate('session-1')
  h.output.handle(delta())
  h.output.handle(delta())
  h.output.handle({ type: 'audio.done', responseId: 'reply-1' })
  h.output.handle(delta('reply-2'))
  const commands = h.socket.sent
  assert.deepEqual(commands.map(event => event.type), ['agent.speak', 'agent.speak', 'agent.speak_end', 'agent.speak'])
  assert.equal(commands[0].audio, audio())
  assert.equal(commands[0].event_id, commands[2].event_id)
  assert.notEqual(commands[0].event_id, commands[3].event_id)
  const event = type => ({ type, source_event_id: commands[0].event_id })
  h.socket.event(event('agent.speak_started'))
  h.socket.event(event('agent.speak_started'))
  h.socket.event(event('agent.speak_ended'))
  h.socket.event(event('agent.speak_ended'))
  assert.deepEqual(h.receipts, [['started', 'reply-1', ''], ['ended', 'reply-1', '']])
})

test('interrupt cancels every queued reply and discards late media receipts', async t => {
  const h = harness(t)
  await h.ready()
  h.output.activate('session-1')
  h.output.handle(delta())
  const utterance = h.socket.sent[0].event_id
  h.output.handle({ type: 'playback.clear', reason: 'user_interruption' })
  assert.equal(h.socket.sent.at(-1).type, 'agent.interrupt')
  assert.deepEqual(h.receipts, [['cancelled', 'reply-1', 'user_interruption']])
  h.socket.event({ type: 'agent.speak_started', source_event_id: utterance })
  assert.equal(h.receipts.length, 1)
  h.output.handle(delta('reply-2'))
  assert.notEqual(h.socket.sent.at(-1).event_id, utterance)
})

test('socket loss releases upstream session and returns subsequent replies to local audio', async t => {
  const h = harness(t)
  await h.ready()
  h.output.activate('session-1')
  h.output.handle(delta())
  h.socket.terminate()
  await h.output.stopping
  assert.deepEqual(h.stopped, ['session-1'])
  assert.equal(h.sent.at(-1).state, 'error')
  assert.deepEqual(h.receipts, [['cancelled', 'reply-1', 'connection_failed']])
  assert.equal(h.output.handle(delta('reply-2')), false)
})

test('cancel during token allocation releases the late session without starting media', async t => {
  let finishToken
  let starts = 0
  const h = harness(t, { api: {
    createToken: () => new Promise(resolve => { finishToken = resolve }),
    start: async () => { starts += 1 },
  } })
  h.output.start()
  const stopping = h.output.stop()
  finishToken({ session_id: 'late-session', session_token: 'jwt' })
  await stopping
  assert.equal(starts, 0)
  assert.deepEqual(h.stopped, ['late-session'])
  assert.equal(h.sent.at(-1).state, 'off')
})

test('failed startup releases an allocated session; repeated stop is idempotent', async t => {
  const h = harness(t, { api: { start: async () => { throw new Error('contains private details') } } })
  await h.output.start()
  await h.output.stop()
  await h.output.stop()
  assert.deepEqual(h.stopped, ['session-1'])
  assert.doesNotMatch(JSON.stringify(h.sent), /private details/)
})

test('missing browser readiness and media backpressure stop paid sessions', async t => {
  const h = harness(t, { readyTimeoutMs: 20 })
  await h.ready()
  await new Promise(resolve => setTimeout(resolve, 40))
  await h.output.stopping
  assert.equal(h.sent.at(-1).reason, 'playback_unavailable')
  await h.ready()
  h.output.activate('session-1')
  h.socket.readyState = 1
  h.socket.bufferedAmount = 3 * 1024 * 1024
  h.output.handle(delta())
  await h.output.stopping
  assert.equal(h.sent.at(-1).state, 'error')
})

test('PCM resampling retains phase across chunks and preserves the 24 kHz fast path', () => {
  const whole = Buffer.alloc(9600)
  for (let index = 0; index < 4800; index += 1) whole.writeInt16LE(Math.round(12000 * Math.sin(index / 12)), index * 2)
  const stream = new AvatarPcmStream()
  const chunks = []
  for (let offset = 0; offset < whole.length; offset += 254) {
    chunks.push(stream.append(whole.subarray(offset, offset + 254).toString('base64'), 48000))
  }
  chunks.push(stream.flush())
  const single = new AvatarPcmStream()
  const expected = Buffer.concat([single.append(whole.toString('base64'), 48000), single.flush()])
  assert.equal(expected.length, 4800)
  assert.deepEqual(Buffer.concat(chunks), expected)
  assert.deepEqual(new AvatarPcmStream().append(whole.toString('base64'), 24000), whole)
  assert.throws(() => new AvatarPcmStream().append('%%%!', 24000))
  assert.throws(() => new AvatarPcmStream().append('AQ==', 24000))
  assert.throws(() => new AvatarPcmStream().append(audio(), 0))
})

test('the duration limit releases an active session even when media remains connected', async t => {
  const h = harness(t, { config: { sandbox: true, maxSessionSeconds: 0.02, idleSeconds: 0 } })
  await h.ready()
  h.output.activate('session-1')
  await new Promise(resolve => setTimeout(resolve, 40))
  await h.output.stopping
  assert.deepEqual(h.stopped, ['session-1'])
  assert.equal(h.sent.at(-1).reason, 'session_expired')
})

test('speech-idle silence releases the session before the hard cap', async t => {
  const h = harness(t, { config: { sandbox: true, maxSessionSeconds: 10, idleSeconds: 0.03 } })
  await h.ready()
  h.output.activate('session-1')
  await new Promise(resolve => setTimeout(resolve, 50))
  await h.output.stopping
  assert.deepEqual(h.stopped, ['session-1'])
  assert.equal(h.sent.at(-1).reason, 'session_idle')
})

test('speech and listening reset idle; mute-equivalent idle state does not', async t => {
  const h = harness(t, { config: { sandbox: true, maxSessionSeconds: 10, idleSeconds: 0.05 } })
  await h.ready()
  h.output.activate('session-1')
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(h.output.handle(delta()), true)
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(h.output.run?.cancelled, false)
  h.output.handle({ type: 'voice.state', state: 'listening' })
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.equal(h.output.run?.cancelled, false)
  h.output.handle({ type: 'voice.state', state: 'idle' })
  await new Promise(resolve => setTimeout(resolve, 70))
  await h.output.stopping
  assert.equal(h.sent.at(-1).reason, 'session_idle')
})

test('provider unavailability cancels avatar playback without failing the Gateway', async t => {
  const h = harness(t)
  await h.ready()
  h.output.activate('session-1')
  h.output.handle(delta())
  assert.equal(h.output.handle({ type: 'voice.connection', state: 'unavailable' }), false)
  await h.output.stopping
  assert.deepEqual(h.receipts, [['cancelled', 'reply-1', 'voice_unavailable']])
  assert.equal(h.output.handle(delta('next-response')), false)
})
