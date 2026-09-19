import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { registerLiveTranslateRoutes } from '../src/voice/translate/routes.mjs'
import { speakTranslation } from '../src/voice/translate/speak.mjs'

function fakeSynthesizer(config, { onAudio }) {
  return {
    async start() {},
    sendText(text) {
      this.text = text
      onAudio(Buffer.from([1, 0, 2, 0]))
    },
    async finish() {},
  }
}

test('speak translation uses cascade TTS and does not take a studio profile', async () => {
  const seen = []
  const wav = await speakTranslation({
    text: '你好。',
    cascadeConfig: { tts: { sampleRate: 24000, voice: 'Chelsie' } },
    createSynthesizer: (config, handlers) => {
      seen.push(config.tts.voice)
      const synth = fakeSynthesizer(config, handlers)
      const send = synth.sendText.bind(synth)
      synth.sendText = text => {
        seen.push(text)
        send(text)
      }
      return synth
    },
  })
  assert.deepEqual(seen, ['Chelsie', '你好。'])
  assert.equal(wav.subarray(0, 4).toString(), 'RIFF')
  await assert.rejects(
    () => speakTranslation({ text: '  ', cascadeConfig: { tts: {} }, createSynthesizer: fakeSynthesizer }),
    /没有可朗读的译文/,
  )
})

test('translate speak route reads text only', async () => {
  const app = express()
  app.use(express.json())
  const sent = []
  registerLiveTranslateRoutes(app, {
    cascadeConfig: { tts: { sampleRate: 16000, voice: 'Tina' } },
    createSynthesizer: (config, handlers) => {
      sent.push({ voice: config.tts.voice, profile: config.profileId })
      const synth = fakeSynthesizer(config, handlers)
      const send = synth.sendText.bind(synth)
      synth.sendText = text => {
        sent.push(text)
        send(text)
      }
      return synth
    },
  })
  const server = await new Promise(resolve => {
    const http = app.listen(0, '127.0.0.1', () => resolve(http))
  })
  try {
    const { port } = server.address()
    const response = await fetch(`http://127.0.0.1:${port}/api/translate/speak`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '为中国。', profile_id: 'liu-zhenyun', voice: 'celebrity' }),
    })
    const payload = await response.json()
    assert.equal(response.ok, true)
    assert.equal(typeof payload.audio_base64, 'string')
    assert.equal(sent[0].voice, 'Tina')
    assert.equal(sent[0].profile, undefined)
    assert.equal(sent[1], '为中国。')
  } finally {
    await new Promise((done, fail) => server.close(error => error ? fail(error) : done()))
  }
})
