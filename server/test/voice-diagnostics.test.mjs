import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { VoiceDiagnostics, registerVoiceDiagnosticsRoutes } from '../src/diagnostics/voice-diagnostics.mjs'

test('voice diagnostics redact payloads, isolate owners, bound retention and measure explicit stages', () => {
  let now = 1000
  const diagnostics = new VoiceDiagnostics({ now: () => now })
  const observe = diagnostics.observe('a', 'session-a')
  observe({ type: 'input_audio_buffer.speech_started', transcript: 'SECRET', apiKey: 'SECRET' })
  now += 400; observe({ type: 'cascade.timing', name: 'speech_end_detected', ms: 0 })
  now += 200; observe({ type: 'cascade.timing', name: 'asr_finalized', ms: 200 })
  observe({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'SECRET' })
  observe({ type: 'response.created', response: { id: 'resp-1' } })
  now += 300; observe({ type: 'cascade.timing', name: 'llm_first_token', ms: 300, response_id: 'resp-1' })
  observe({ type: 'response.audio.delta', response_id: 'resp-1', delta: 'SECRET' })
  observe({ type: 'response.audio.delta', response_id: 'resp-1', delta: 'SECRET' })
  assert.equal(diagnostics.list('a').filter(x => x.stage === 'playback_start').length, 0)
  now += 50; observe({ type: 'client.playback.started', response_id: 'resp-1' })
  observe({ type: 'client.playback.started', response_id: 'resp-1' })
  assert.equal(diagnostics.list('a').filter(x => x.stage === 'playback_start').length, 1)
  observe({ type: 'error', error: { message: '/private/SECRET' } })
  observe({ type: 'cascade.timing', name: 'SECRET', ms: 9 })
  const entries = diagnostics.list('a')
  assert.equal(entries.filter(x => x.stage === 'tts_first_byte').length, 1)
  assert.equal(entries.filter(x => x.stage === 'asr_final').length, 1)
  assert.equal(entries.find(x => x.stage === 'speech_end').durationMs, 400)
  assert.equal(entries.find(x => x.stage === 'asr_final').durationFrom, '停口')
  assert.equal(entries.find(x => x.stage === 'llm_first_token').durationMs, 300)
  assert.ok(!JSON.stringify(entries).includes('SECRET'))
  assert.deepEqual(diagnostics.list('b'), [])
  for (let i = 0; i < 600; i++) observe({ type: 'error', message: 'SECRET' })
  assert.equal(diagnostics.list('a').length, 500)
  assert.deepEqual(new VoiceDiagnostics().list('a'), [])
})

test('voice diagnostics HTTP requires identity and exposes only its bounded runtime ring', async t => {
  const diagnostics = new VoiceDiagnostics()
  diagnostics.observe('a', 'one')({ type: 'error', message: 'SECRET' })
  diagnostics.observe('b', 'two')({ type: 'response.created', response: { id: 'resp-b' } })
  const app = express()
  app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-fixture-owner'] }; next() })
  registerVoiceDiagnosticsRoutes(app, { diagnostics })
  const server = await new Promise(resolve => { const handle = app.listen(0, '127.0.0.1', () => resolve(handle)) })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/diagnostics/voice`
  assert.equal((await fetch(url)).status, 401)
  const response = await (await fetch(`${url}?ownerId=b`, { headers: { 'x-fixture-owner': 'a' } })).json()
  assert.equal(response.entries.length, 1)
  assert.equal(response.entries[0].sessionId, 'one')
  assert.equal(response.retention, 'gateway-runtime')
  assert.ok(!JSON.stringify(response).includes('SECRET'))
})
