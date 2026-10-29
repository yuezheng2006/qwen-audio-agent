import assert from 'node:assert/strict'
import test from 'node:test'
import { createSynthesizer } from '../src/voice/cascade/adapters/tts.mjs'
import { createRecognizer } from '../src/voice/cascade/adapters/stt.mjs'

function jsonResponse(payload) {
  return {
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => payload,
    text: async () => '',
  }
}

test('FireRed and Breeze TTS adapters use the local sidecar contract', async () => {
  for (const [provider, baseUrl] of [
    ['firered', 'http://firered.test'],
    ['breeze', 'http://breeze.test'],
  ]) {
    const calls = []
    const audio = []
    const synthesizer = createSynthesizer({
      tts: {
        provider,
        model: 'test-model',
        voice: 'test-voice',
        sampleRate: 24000,
        ...(provider === 'firered'
          ? { fireRedBaseUrl: baseUrl }
          : { breezeBaseUrl: baseUrl }),
      },
    }, {
      onAudio: chunk => audio.push(chunk),
      fetchImpl: async (url, options) => {
        calls.push({ url, options })
        return jsonResponse({ audio_base64: Buffer.from('pcm').toString('base64') })
      },
    })
    await synthesizer.start()
    synthesizer.sendText('你好。')
    await synthesizer.finish()
    assert.equal(calls[0].url, `${baseUrl}/v1/tts`)
    assert.equal(JSON.parse(calls[0].options.body).provider, provider)
    assert.equal(audio[0].toString(), 'pcm')
  }
})

test('FireRed and Hojo ASR adapters send WAV to their local sidecar', async () => {
  for (const provider of ['firered', 'hojo', 'ming']) {
    const calls = []
    const recognizer = createRecognizer({
      stt: { provider, url: `http://${provider}.test/v1/asr`, model: 'model', sampleRate: 16000 },
    }, {
      onPartial: text => assert.equal(text, '你好世界'),
      fetchImpl: async (url, options) => {
        calls.push({ url, options })
        return jsonResponse({ text: '你好世界' })
      },
    })
    recognizer.start()
    recognizer.sendAudio(Buffer.from([0, 0, 1, 0]))
    assert.equal(await recognizer.finish(), '你好世界')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].options.headers['content-type'], 'audio/wav')
    assert.equal(calls[0].options.headers['x-provider'], provider)
    assert.equal(Buffer.from(calls[0].options.body).toString('ascii', 0, 4), 'RIFF')
  }
})

test('Ming-3.0 TTS and ASR adapters support SGLang-Omni endpoints, cloning, and single-line Context ASR', async () => {
  const ttsCalls = []
  const audio = []
  const synthesizer = createSynthesizer({
    tts: {
      provider: 'ming-3.0-tts',
      model: 'inclusionAI/Ming-3.0-tts-0.5B',
      sampleRate: 44100,
      mingBaseUrl: 'http://127.0.0.1:8000/v1/audio/speech',
      refAudio: 'data/wavs/ref.wav',
      refText: '在此奉劝大家别乱打美白针。',
      task: 'TTS',
      instruction: '温柔播客风格',
    },
  }, {
    onAudio: chunk => audio.push(chunk),
    fetchImpl: async (url, options) => {
      ttsCalls.push({ url, body: JSON.parse(options.body) })
      return jsonResponse({ audio_base64: Buffer.from('ming-pcm').toString('base64') })
    },
  })
  await synthesizer.start()
  synthesizer.sendText('傍晚的风从山口吹过来。')
  await synthesizer.finish()
  assert.equal(ttsCalls[0].url, 'http://127.0.0.1:8000/v1/audio/speech')
  assert.equal(ttsCalls[0].body.model, 'inclusionAI/Ming-3.0-tts-0.5B')
  assert.equal(ttsCalls[0].body.input, '傍晚的风从山口吹过来。')
  assert.equal(ttsCalls[0].body.response_format, 'pcm')
  assert.equal(ttsCalls[0].body.ref_audio, 'data/wavs/ref.wav')
  assert.equal(ttsCalls[0].body.ref_text, '在此奉劝大家别乱打美白针。')
  assert.equal(ttsCalls[0].body.task, 'TTS')
  assert.equal(audio[0].toString(), 'ming-pcm')

  const asrCalls = []
  const recognizer = createRecognizer({
    stt: {
      provider: 'ming',
      url: 'http://127.0.0.1:8000/v1/audio/transcriptions',
      model: 'inclusionAI/Ming-3.0-asr-tiny',
      language: 'Chinese',
      context: '电影蜥蜴\n姜知垠,曹承佑',
      sampleRate: 16000,
    },
  }, {
    fetchImpl: async (url, options) => {
      asrCalls.push({ url, body: options.body })
      return jsonResponse({ text: 'Chinese\t这是一部关于电影蜥蜴的讨论' })
    },
  })
  recognizer.start()
  recognizer.sendAudio(Buffer.from([0, 0, 1, 0]))
  const transcript = await recognizer.finish()
  assert.equal(transcript, '这是一部关于电影蜥蜴的讨论')
  assert.equal(asrCalls[0].url, 'http://127.0.0.1:8000/v1/audio/transcriptions')
  assert.equal(asrCalls[0].body.get('model'), 'inclusionAI/Ming-3.0-asr-tiny')
  assert.equal(asrCalls[0].body.get('language'), 'zh')
  assert.equal(asrCalls[0].body.get('prompt'), '电影蜥蜴 姜知垠,曹承佑')
})
