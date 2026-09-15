import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { connectAvatarRoom } from '../src/realtime/avatar-room.js'
import { initialAvatarState, reduceAvatarState } from '../src/realtime/avatar-state.js'

function harness(options = {}) {
  const video = new EventTarget()
  video.readyState = 2
  const audio = {}
  const attached = []
  const detached = []
  const events = []
  const track = kind => ({ kind, attach: element => attached.push([kind, element]), detach: () => detached.push(kind) })
  const videoTrack = track('video')
  const audioTrack = track('audio')
  let room
  class Room extends EventEmitter {
    canPlaybackAudio = !options.blocked
    remoteParticipants = new Map([['avatar', {
      trackPublications: new Map([
        ['video', { track: videoTrack }],
        ...(options.noAudio ? [] : [['audio', { track: audioTrack }]]),
      ]),
    }]])
    constructor() { super(); room = this }
    async connect() {}
    async startAudio() {}
    async disconnect() { this.disconnected = true }
  }
  const sdk = {
    Room,
    RoomEvent: { TrackSubscribed: 'subscribed', TrackUnsubscribed: 'unsubscribed', Disconnected: 'disconnected', Reconnecting: 'reconnecting', AudioPlaybackStatusChanged: 'audio_status' },
    Track: { Kind: { Audio: 'audio', Video: 'video' } },
  }
  const connection = connectAvatarRoom({
    url: 'wss://example.com', token: 'subscriber-token', video, audio,
    loadSdk: options.loadSdk || (async () => sdk), timeoutMs: options.timeoutMs || 1000,
    onReady: () => events.push('ready'), onError: () => events.push('error'),
    onBlocked: blocked => events.push(blocked ? 'blocked' : 'unblocked'),
  })
  return { connection, events, attached, detached, video, audioTrack, sdk, get room() { return room } }
}

test('subscribes existing tracks and acknowledges readiness once without publishing the microphone', async t => {
  const h = harness()
  t.after(() => h.connection.disconnect())
  await h.connection.ready
  assert.deepEqual(h.attached.map(([kind]) => kind), ['video', 'audio'])
  assert.equal(h.events.filter(event => event === 'ready').length, 1)
  h.room.emit('audio_status')
  assert.equal(h.events.filter(event => event === 'ready').length, 1)
  h.connection.disconnect()
  assert.equal(h.room.disconnected, true)
  assert.deepEqual(h.detached, ['video', 'audio'])
})

test('autoplay blocking requires a gesture before switching away from local audio', async t => {
  const h = harness({ blocked: true })
  t.after(() => h.connection.disconnect())
  await h.connection.ready
  assert.ok(h.events.includes('blocked'))
  assert.ok(!h.events.includes('ready'))
  h.room.canPlaybackAudio = true
  await h.connection.startAudio()
  assert.ok(h.events.includes('ready'))
})

test('requires both audio and a video frame before reporting ready', async t => {
  const h = harness({ noAudio: true })
  t.after(() => h.connection.disconnect())
  h.video.readyState = 0
  await h.connection.ready
  h.room.emit('subscribed', h.audioTrack)
  assert.ok(!h.events.includes('ready'))
  h.video.readyState = 2
  h.video.dispatchEvent(new Event('loadeddata'))
  assert.ok(h.events.includes('ready'))
})

test('a lost track immediately detaches media and reports one failure', async () => {
  const h = harness()
  await h.connection.ready
  h.room.emit('unsubscribed')
  h.room.emit('disconnected')
  assert.equal(h.events.filter(event => event === 'error').length, 1)
  assert.equal(h.room.disconnected, true)
})

test('disposal while the SDK loads cannot create an orphan room', async () => {
  let resolveSdk
  const h = harness({ loadSdk: () => new Promise(resolve => { resolveSdk = resolve }) })
  h.connection.disconnect()
  resolveSdk(h.sdk)
  await h.connection.ready
  assert.equal(h.room, undefined)
  assert.deepEqual(h.events, [])
})

test('readiness timeout returns to ordinary audio', async () => {
  const h = harness({ noAudio: true, timeoutMs: 10 })
  await h.connection.ready
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.ok(h.events.includes('error'))
  assert.equal(h.room.disconnected, true)
})

test('state removes room credentials on stop and ignores in-flight ready events after disabling', () => {
  const ready = reduceAvatarState(initialAvatarState(), { type: 'avatar.state', state: 'ready', sessionId: 'one', room: { token: 'secret' } })
  const active = reduceAvatarState(ready, { type: 'avatar.state', state: 'active' })
  assert.equal(active.room.token, 'secret')
  const stopping = reduceAvatarState(active, { type: 'avatar.state', state: 'stopping' })
  assert.equal(stopping.room, undefined)
  assert.equal(stopping.sessionId, undefined)
  assert.equal(reduceAvatarState(stopping, { type: 'avatar.state', state: 'ready' }), stopping)
})
