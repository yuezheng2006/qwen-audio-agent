import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { GatewayServerEvent as Event } from '../../../shared/realtime-events.mjs'
import { LiveAvatarApi } from './liveavatar-api.mjs'
import { AvatarPcmStream } from './pcm-stream.mjs'

const RECEIPTS = {
  'agent.speak_started': 'started',
  'agent.speak_ended': 'ended',
  'agent.speak_interrupted': 'cancelled',
}

export function createLiveAvatarOutputFactory(config = {}, dependencies = {}) {
  if (!config.apiKey || !config.avatarId) return null
  const api = dependencies.api || new LiveAvatarApi(config)
  return options => new LiveAvatarOutput({ config, api, ...dependencies, ...options })
}

// One output belongs to one authenticated Gateway connection. Audio never
// loops through the browser, and enabling an avatar never replaces a provider.
export class LiveAvatarOutput {
  constructor({ config, api, send, onPlayback, createSocket = url => new WebSocket(url),
    readyTimeoutMs = 20_000, playbackGraceMs = 15_000, log = () => {} }) {
    Object.assign(this, { config, api, send, onPlayback, createSocket, readyTimeoutMs, playbackGraceMs, log })
    this.run = null
    this.closed = false
    this.stopping = null
  }

  status(state, fields = {}) {
    this.send({ type: Event.AVATAR_STATE, available: true, sandbox: this.config.sandbox, state, ...fields })
  }

  start() {
    if (this.closed || this.stopping) return Promise.resolve()
    if (this.run) return this.run.startup
    const run = { cancelled: false, active: false, responses: new Map(), utterances: new Map(), timers: new Set() }
    this.run = run
    this.status('connecting')
    run.startup = this.open(run).catch(() => {
      if (!run.cancelled) void this.stop('connection_failed')
    })
    return run.startup
  }

  async open(run) {
    const token = await this.api.createToken()
    run.sessionId = token.session_id
    if (!run.sessionId || !token.session_token) throw new Error('Invalid session token')
    if (run.cancelled) return
    const session = await this.api.start(token.session_token)
    if (run.cancelled) return
    if (!session.livekit_url || !session.livekit_client_token || !session.ws_url) {
      throw new Error('Incomplete LiveAvatar session')
    }
    // Bound idle, missing-browser and active sessions locally as well as upstream.
    this.timer(run, () => void this.stop('session_expired'), this.config.maxSessionSeconds * 1000)
    const socket = this.createSocket(session.ws_url)
    run.socket = socket
    await new Promise((resolve, reject) => {
      let connected = false
      const readyTimer = this.timer(run, () => reject(new Error('Media readiness timeout')), this.readyTimeoutMs)
      run.rejectReady = reject
      socket.on('message', raw => {
        if (run.cancelled) return
        let event
        try { event = JSON.parse(raw.toString()) } catch { return }
        if (event.type === 'session.state_updated' && event.state === 'connected' && !connected) {
          connected = true
          run.mediaReady = true
          clearTimeout(readyTimer)
          resolve()
        } else if (event.type === 'error' || (event.type === 'session.state_updated'
          && ['disconnected', 'closing', 'closed'].includes(event.state))) {
          reject(new Error('Media unavailable'))
          void this.stop('connection_failed')
        } else {
          this.receipt(run, event)
        }
      })
      socket.on('error', () => {
        reject(new Error('Media unavailable'))
        if (!run.cancelled) void this.stop('connection_failed')
      })
      socket.on('close', () => {
        reject(new Error('Media disconnected'))
        if (!run.cancelled) void this.stop('connection_failed')
      })
    })
    if (run.cancelled) return
    const heartbeat = setInterval(() => {
      try { this.command(run, { type: 'session.keep_alive', event_id: randomUUID() }) }
      catch { void this.stop('connection_failed') }
    }, 30_000)
    heartbeat.unref?.()
    run.timers.add(heartbeat)
    run.browserTimer = this.timer(run, () => void this.stop('playback_unavailable'), this.readyTimeoutMs)
    this.status('ready', {
      sessionId: run.sessionId,
      room: { url: session.livekit_url, token: session.livekit_client_token },
    })
  }

  canActivate(sessionId) {
    return Boolean(this.run?.mediaReady && !this.run.active && !this.run.cancelled && this.run.sessionId === sessionId)
  }

  activate(sessionId) {
    if (!this.canActivate(sessionId)) return false
    clearTimeout(this.run.browserTimer)
    this.run.active = true
    this.status('active', { sessionId })
    this.armIdle(this.run)
    return true
  }

  timer(run, callback, ms) {
    const timer = setTimeout(() => { run.timers.delete(timer); callback() }, ms)
    timer.unref?.()
    run.timers.add(timer)
    return timer
  }

  // Hard cap is session start → maxSessionSeconds. Idle is last speech →
  // idleSeconds. Mute is not speech and does not stop the session.
  armIdle(run = this.run) {
    const ms = Number(this.config.idleSeconds) * 1000
    if (!(ms > 0) || !run?.active || run.cancelled) return
    if (run.idleTimer) {
      clearTimeout(run.idleTimer)
      run.timers.delete(run.idleTimer)
    }
    run.idleTimer = this.timer(run, () => void this.stop('session_idle'), ms)
  }

  command(run, payload) {
    if (!run.mediaReady || run.socket?.readyState !== WebSocket.OPEN
      || run.socket.bufferedAmount > 2 * 1024 * 1024) throw new Error('Media unavailable')
    run.socket.send(JSON.stringify(payload))
  }

  audio(run, response, bytes) {
    // At most one second per packet, below the upstream 1 MB limit. Preserve
    // small provider chunks so there is no extra one-second buffering delay.
    for (let offset = 0; offset < bytes.length; offset += 48_000) {
      const chunk = bytes.subarray(offset, offset + 48_000)
      this.command(run, { type: 'agent.speak', event_id: response.id, audio: chunk.toString('base64') })
      response.durationMs += chunk.length / 48
    }
  }

  seal(run, response) {
    if (!response || response.sealed) return
    this.audio(run, response, response.pcm.flush())
    this.command(run, { type: 'agent.speak_end', event_id: response.id })
    response.sealed = true
    run.current = null
  }

  // true means this output consumed the event; false keeps ordinary Web Audio.
  handle(event) {
    const run = this.run
    if (event.type === Event.VOICE_CONNECTION && event.state === 'unavailable') {
      void this.stop('voice_unavailable')
      return false
    }
    if ([Event.VOICE_DEACTIVATED, Event.INPUT_SUSPEND, Event.GATEWAY_DISCONNECTED].includes(event.type)
      || (event.type === Event.VOICE_SLEEP && ['sleeping', 'enabled'].includes(event.state))) {
      void this.stop('disabled')
      return false
    }
    if (event.type === Event.PLAYBACK_CLEAR) {
      this.interrupt(event.reason || 'user_interruption')
      this.armIdle(run)
      return false
    }
    if (!run?.active || run.cancelled) return false
    if (event.type === Event.VOICE_STATE
      && ['listening', 'processing', 'speaking'].includes(event.state)) {
      this.armIdle(run)
      return false
    }
    if (event.type !== Event.AUDIO_DELTA && event.type !== Event.AUDIO_DONE) return false
    try {
      let response = run.responses.get(event.responseId)
      if (event.type === Event.AUDIO_DELTA) {
        if (!response) {
          this.seal(run, run.current)
          if (run.responses.size >= 32) throw new Error('Too many queued responses')
          response = { id: randomUUID(), responseId: event.responseId, pcm: new AvatarPcmStream(), durationMs: 0 }
          run.responses.set(event.responseId, response)
          run.utterances.set(response.id, response)
          run.current = response
        }
        if (response.sealed) throw new Error('Audio after response boundary')
        this.audio(run, response, response.pcm.append(event.audio, event.sampleRate))
        clearTimeout(response.watchdog)
        run.timers.delete(response.watchdog)
        response.watchdog = this.timer(run, () => void this.stop('playback_unavailable'),
          Math.min(120_000, response.durationMs + this.playbackGraceMs))
        this.armIdle(run)
      } else {
        this.seal(run, response)
        this.armIdle(run)
      }
    } catch {
      // Cancel this response instead of replaying a partial utterance locally.
      // The presentation runtime suppresses any late chunks for cancelled ids.
      void this.stop('connection_failed')
    }
    return true
  }

  receipt(run, event) {
    const state = RECEIPTS[event.type]
    const response = run.utterances.get(event.source_event_id)
    if (!run.active || !state || !response) return
    if (state === 'started') {
      if (response.started) return
      response.started = true
    } else {
      clearTimeout(response.watchdog)
      run.timers.delete(response.watchdog)
      run.responses.delete(response.responseId)
      run.utterances.delete(response.id)
      if (run.current === response) run.current = null
    }
    this.onPlayback(state, response.responseId, state === 'cancelled' ? 'user_interruption' : '')
  }

  interrupt(reason) {
    const run = this.run
    if (!run) return
    const responses = [...run.responses.values()]
    run.responses.clear()
    run.utterances.clear()
    run.current = null
    if (run.mediaReady && !run.cancelled) {
      try { this.command(run, { type: 'agent.interrupt', event_id: randomUUID() }) }
      catch { void this.stop('connection_failed') }
    }
    for (const response of responses) {
      clearTimeout(response.watchdog)
      run.timers.delete(response.watchdog)
      this.onPlayback('cancelled', response.responseId, reason)
    }
  }

  stop(reason = 'disabled') {
    if (this.stopping) return this.stopping
    const run = this.run
    if (!run) return Promise.resolve()
    run.active = false
    run.cancelled = true
    this.interrupt(reason)
    for (const timer of run.timers) clearTimeout(timer)
    run.timers.clear()
    run.rejectReady?.(new Error('Cancelled'))
    run.socket?.terminate()
    this.status('stopping', { reason })
    this.stopping = Promise.resolve().then(async () => {
      await run.startup
      if (run.sessionId) {
        // Stop is idempotent. Retry a transient HTTP failure without exposing
        // upstream details or leaving an unbounded paid session behind.
        try { await this.api.stop(run.sessionId) }
        catch {
          try { await this.api.stop(run.sessionId) }
          catch { this.log('avatar.stop_failed', { sessionId: run.sessionId }) }
        }
      }
    }).finally(() => {
      if (this.run === run) this.run = null
      this.stopping = null
      this.status(['disabled', 'connection_closed'].includes(reason) ? 'off' : 'error', { reason })
    })
    return this.stopping
  }

  close() {
    this.closed = true
    return this.stop('connection_closed')
  }
}
