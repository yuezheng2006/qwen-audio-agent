import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveCascadeConfig } from '../src/core/config.mjs'
import {
  GeminiSynthesizer,
  pcm16FromWav,
} from '../src/voice/cascade/adapters/gemini-tts.mjs'
import { createSynthesizer, listTtsProviders } from '../src/voice/cascade/adapters/tts.mjs'

function wavFromPcm(pcm, sampleRate = 24000) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

test('cascade config uses the Google key and does not borrow the DashScope key', () => {
  const cascade = resolveCascadeConfig({
    CASCADE_TTS_PROVIDER: 'gemini-tts',
    DASHSCOPE_API_KEY: 'dash-key',
    GOOGLE_API_KEY: 'google-key',
    GEMINI_TTS_MODEL: 'flash-lite',
    GEMINI_TTS_STYLE: 'warm',
  })
  assert.equal(cascade.tts.provider, 'gemini')
  assert.equal(cascade.tts.model, 'gemini-3.8-flash-lite-tts')
  assert.equal(cascade.tts.voice, 'Kore')
  assert.equal(cascade.tts.apiKey, 'google-key')
  assert.equal(cascade.tts.instruction, 'warm')
  assert.equal(cascade.tts.apiKey === 'dash-key', false)
})

test('tts registry lists gemini', () => {
  assert.ok(listTtsProviders().includes('gemini'))
})

test('gemini synthesizer posts verbatim text and emits 24k pcm', async () => {
  const pcm = Buffer.alloc(4)
  pcm.writeInt16LE(1000, 0)
  pcm.writeInt16LE(-1000, 2)
  const chunks = []
  const calls = []
  const synthesizer = new GeminiSynthesizer({
    tts: {
      apiKey: 'google-key',
      voice: 'Kore',
      model: 'gemini-3.8-flash-tts',
      instruction: 'casual',
      sampleRate: 24000,
      geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    },
  }, {
    onAudio: buffer => chunks.push(buffer),
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), headers: options.headers, body: JSON.parse(options.body) })
      return {
        ok: true,
        json: async () => ({ output_audio: { data: wavFromPcm(pcm).toString('base64') } }),
      }
    },
  })
  await synthesizer.start()
  synthesizer.sendText('。')
  synthesizer.sendText('今天好。')
  await synthesizer.finish()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
  assert.equal(calls[0].headers['x-goog-api-key'], 'google-key')
  assert.equal(calls[0].body.model, 'gemini-3.8-flash-tts')
  assert.equal(calls[0].body.input[0].content[0].text, '今天好。')
  assert.equal(calls[0].body.input[0].content[0].annotations[0].style, 'casual')
  assert.equal(calls[0].body.generation_config.speech_config[0].voice, 'Kore')
  assert.deepEqual([...chunks[0]], [...pcm])
})

test('pcm16FromWav keeps the first channel and resamples to 24k', () => {
  const stereo = Buffer.alloc(8)
  stereo.writeInt16LE(2000, 0)
  stereo.writeInt16LE(9, 2)
  stereo.writeInt16LE(-2000, 4)
  stereo.writeInt16LE(9, 6)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + stereo.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(12000, 24)
  header.writeUInt32LE(12000 * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(stereo.length, 40)
  const pcm = pcm16FromWav(Buffer.concat([header, stereo]), 24000)
  assert.equal(pcm.length, 8)
  assert.equal(pcm.readInt16LE(0), 2000)
})

test('createSynthesizer requires a Google key before speaking', async () => {
  const synthesizer = createSynthesizer({ tts: { provider: 'gemini', voice: 'Kore' } }, {})
  await assert.rejects(synthesizer.start(), /GOOGLE_API_KEY/)
})
