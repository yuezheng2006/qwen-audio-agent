import assert from 'node:assert/strict'
import test from 'node:test'
import { createCascadeAsrService } from '../src/voice/studio/asr.mjs'
import { pcm16ToWav } from '../src/voice/studio/preview.mjs'

test('cascade ASR service transcribes a real PCM16 WAV through the configured recognizer', async () => {
  const calls = []
  const service = createCascadeAsrService({
    cascadeConfig: {
      stt: { provider: 'dashscope', sampleRate: 16_000 },
    },
    readFileImpl: async path => {
      calls.push(['read', path])
      return pcm16ToWav(Buffer.alloc(3_200), 16_000)
    },
    createRecognizerImpl: (_config, handlers) => ({
      start: async () => calls.push(['start', handlers.languageHints]),
      sendAudio: audio => calls.push(['audio', audio.length]),
      finish: async () => '真实转写成功',
      abort: () => calls.push(['abort']),
    }),
  })

  const result = await service.transcribe({ source: '/tmp/input.wav', language: 'zh' })
  assert.deepEqual(result, {
    status: 'ok',
    text: '真实转写成功',
    provider: 'dashscope',
    sample_rate: 16_000,
  })
  assert.deepEqual(calls, [
    ['read', '/tmp/input.wav'],
    ['start', ['zh']],
    ['audio', 3_200],
    ['abort'],
  ])
})

test('cascade ASR service rejects incompatible WAV input without claiming success', async () => {
  const service = createCascadeAsrService({
    cascadeConfig: { stt: { provider: 'dashscope', sampleRate: 16_000 } },
    readFileImpl: async () => Buffer.from('not-a-wav'),
    createRecognizerImpl: () => { throw new Error('must not start') },
  })

  const result = await service.transcribe({ source: '/tmp/input.mp3' })
  assert.equal(result.status, 'failed')
  assert.equal(result.error_code, 'asr_input_invalid')
})
