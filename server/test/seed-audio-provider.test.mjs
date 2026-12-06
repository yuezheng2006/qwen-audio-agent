import assert from 'node:assert/strict'
import test from 'node:test'
import { createSeedAudioProvider, extractSeedAudioUrls } from '../src/media/seed-audio-provider.mjs'

const wav = Buffer.alloc(48)
wav.write('RIFF'); wav.write('WAVE', 8); wav.write('data', 36); wav.writeUInt32LE(4, 40); wav.write('test', 44)

test('Seed Audio client submits the prompt and downloads content.audios.url', async () => {
  const calls = []
  const provider = createSeedAudioProvider({ apiKey: 'test-key', fetchImpl: async (url, init) => {
    calls.push({ url, init })
    if (calls.length === 1) return new Response(JSON.stringify({ id: 'req-1', model: 'doubao-seed-audio-1-5-261128', output_format: 'wav', content: { audios: { url: 'https://tos-cn-beijing.volces.com/audio.wav', type: 'speaker' }, subtitles: {} }, usage: { output_audio_duration: 8 } }), { status: 200 })
    return new Response(wav, { status: 200 })
  } })
  const result = await provider.generate({ prompt: '请说：你好', audioConfig: { sample_rate: 44100 } })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-key')
  assert.equal(JSON.parse(calls[0].init.body).content[0].text, '请说：你好')
  assert.equal(result.outputs[0].type, 'speaker')
  assert.deepEqual(result.outputs[0].bytes, wav)
  assert.equal(result.usage.output_audio_duration, 8)
})

test('Seed Audio response URL extractor accepts one or multiple returned tracks', () => {
  assert.deepEqual(extractSeedAudioUrls({ content: { audios: [{ url: 'https://a.volces.com/1' }, { audio_url: { url: 'https://b.volcengine.com/2' } }] } }), [
    { url: 'https://a.volces.com/1', type: 'audio', description: '' },
    { url: 'https://b.volcengine.com/2', type: 'audio', description: '' },
  ])
})

test('Seed Audio rejects invalid inputs, missing credentials, failed API responses and untrusted output URLs', async () => {
  let calls = 0
  const missing = createSeedAudioProvider({ apiKey: '', fetchImpl: async () => { calls++ } })
  await assert.rejects(missing.generate({ prompt: 'hi' }), { code: 'ark_api_key_missing' })
  await assert.rejects(createSeedAudioProvider({ apiKey: 'x' }).generate({ prompt: ' ' }), TypeError)
  assert.equal(calls, 0)

  const failed = createSeedAudioProvider({ apiKey: 'x', fetchImpl: async () => new Response(JSON.stringify({ error: { code: 'ModelNotOpen', message: 'not open' } }), { status: 404 }) })
  await assert.rejects(failed.generate({ prompt: '请说：你好' }), /ModelNotOpen/)

  const untrusted = createSeedAudioProvider({ apiKey: 'x', fetchImpl: async (_url, init) => init.method === 'POST'
    ? new Response(JSON.stringify({ content: { audios: { url: 'https://example.com/audio.wav' } } }), { status: 200 })
    : new Response(wav, { status: 200 }) })
  await assert.rejects(untrusted.generate({ prompt: '请说：你好' }), /不受信任/)
})
