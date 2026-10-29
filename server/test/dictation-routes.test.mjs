import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { registerDictationRoutes } from '../src/app/dictation-routes.mjs'

test('multipart dictation delivers audio and settings, errors remain recoverable', async t => {
  const app = express()
  let input
  registerDictationRoutes(app, { runtime: { status: async () => ({ ready: true }), transcribe: async value => { input = value; return { raw: 'm l x', text: 'MLX' } } } })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => server.close())
  const url = `http://127.0.0.1:${server.address().port}`
  const form = new FormData()
  form.append('audio', new Blob(['audio']), 'test.wav'); form.append('mode', 'terms'); form.append('glossary', 'MLX = m l x')
  const response = await fetch(`${url}/api/dictation/transcribe`, { method: 'POST', body: form })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).text, 'MLX')
  assert.equal(input.bytes.toString(), 'audio')
  assert.equal(input.glossary, 'MLX = m l x')
  assert.equal(input.signal.aborted, false)
  const invalid = await fetch(`${url}/api/dictation/transcribe`, { method: 'POST', body: new FormData() })
  assert.equal(invalid.status, 400)
  assert.equal((await (await fetch(`${url}/api/dictation/status`)).json()).ready, true)
})
