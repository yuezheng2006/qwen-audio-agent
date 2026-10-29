import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createGeminiCloneProvider } from '../src/voice/studio/providers/gemini.mjs'

test('Gemini clone provider posts reference and consent audio to Voices API', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gemini-clone-'))
  const source = join(dir, 'source.wav')
  const consent = join(dir, 'consent.wav')
  writeFileSync(source, Buffer.from('source'))
  writeFileSync(consent, Buffer.from('consent'))
  let request
  const provider = createGeminiCloneProvider({
    apiKey: 'google-key',
    endpoint: 'https://gemini.test/v1beta/voices',
    fetchImpl: async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) }
      return { ok: true, json: async () => ({ id: 'voice_test_123' }) }
    },
  })
  const result = await provider.enroll({
    label: '刘震云·北大·降噪 · Gemini',
    sample: { kind: 'file', path: source },
    consent: { kind: 'file', path: consent },
  })
  assert.equal(result.remoteId, 'voice_test_123')
  assert.equal(request.url, 'https://gemini.test/v1beta/voices')
  assert.equal(request.options.headers['x-goog-api-key'], 'google-key')
  assert.equal(request.body.store, true)
  assert.equal(request.body.voice.type, 'replicated')
  assert.equal(Buffer.from(request.body.voice.replicated.source_audio.data, 'base64').toString(), 'source')
  assert.equal(Buffer.from(request.body.voice.replicated.consent_audio.data, 'base64').toString(), 'consent')
})

test('Gemini clone provider fails closed without consent audio', async () => {
  const provider = createGeminiCloneProvider({ apiKey: 'google-key', fetchImpl: async () => ({}) })
  await assert.rejects(
    provider.enroll({ sample: { kind: 'url', url: 'data:audio/wav;base64,c291cmNl' } }),
    /consent/,
  )
})

test('Gemini clone provider accepts browser recorder codec parameters', async () => {
  let body
  const provider = createGeminiCloneProvider({
    apiKey: 'google-key',
    fetchImpl: async (_url, options) => {
      body = JSON.parse(options.body)
      return { ok: true, json: async () => ({ id: 'voice_webm_123' }) }
    },
  })
  const result = await provider.enroll({
    sample: { kind: 'url', url: 'data:audio/webm;codecs=opus;base64,c291cmNl' },
    consent: { kind: 'url', url: 'data:audio/webm;codecs=opus;base64,Y29uc2VudA==' },
  })
  assert.equal(result.remoteId, 'voice_webm_123')
  assert.equal(body.voice.replicated.source_audio.mime_type, 'audio/webm')
  assert.equal(body.voice.replicated.consent_audio.mime_type, 'audio/webm')
  assert.equal(Buffer.from(body.voice.replicated.source_audio.data, 'base64').toString(), 'source')
})
