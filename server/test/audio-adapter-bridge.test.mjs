import assert from 'node:assert/strict'
import test from 'node:test'
import { createStreamingAudioAdapter, createStreamingTranscriptionAdapter } from '../src/voice/cascade/adapters/audio-adapter.mjs'

test('streaming STT bridge exposes transcribe with text and metadata', async () => {
  const calls = []
  const adapter = createStreamingTranscriptionAdapter({
    id: 'fake-stt',
    capabilities: { languages: ['zh'], stream: true },
    create: ({ onPartial }) => ({
      start: async () => calls.push('start'),
      sendAudio: audio => { calls.push(`audio:${audio.length}`); onPartial?.('你好') },
      finish: async () => { calls.push('finish'); return '你好，聆界。' },
      abort: () => calls.push('abort'),
    }),
  })
  const result = await adapter.transcribe({ audio: Buffer.alloc(320) })
  assert.equal(result.text, '你好，聆界。')
  assert.equal(result.sampleRate, 16000)
  assert.deepEqual(calls, ['start', 'audio:320', 'finish'])
})

test('streaming STT bridge aborts when recognition fails', async () => {
  let aborted = 0
  const adapter = createStreamingTranscriptionAdapter({
    id: 'broken-stt',
    create: () => ({ start: async () => {}, sendAudio: () => {}, finish: async () => { throw new Error('boom') }, abort: () => { aborted += 1 } }),
  })
  await assert.rejects(() => adapter.transcribe({ audio: Buffer.from([1]) }), /boom/)
  assert.equal(aborted, 1)
})

test('streaming TTS bridge exposes synthesize while preserving PCM and metadata', async () => {
  const calls = []
  const adapter = createStreamingAudioAdapter({
    id: 'fake-tts',
    capabilities: { languages: ['zh'], stream: true },
    sampleRate: 24000,
    create: ({ onAudio }) => ({
      start: async () => calls.push('start'),
      sendText: text => { calls.push(`text:${text}`); onAudio(Buffer.from([1, 2])) },
      finish: async () => calls.push('finish'),
      abort: () => calls.push('abort'),
    }),
  })
  const result = await adapter.synthesize({ text: '你好' })
  assert.deepEqual([...result.audio], [1, 2])
  assert.equal(result.sampleRate, 24000)
  assert.deepEqual(calls, ['start', 'text:你好', 'finish'])
})

test('streaming TTS bridge aborts when generation fails', async () => {
  let aborted = 0
  const adapter = createStreamingAudioAdapter({
    id: 'broken-tts',
    create: () => ({ start: async () => {}, sendText: () => {}, finish: async () => { throw new Error('boom') }, abort: () => { aborted += 1 } }),
  })
  await assert.rejects(() => adapter.synthesize({ text: 'x' }), /boom/)
  assert.equal(aborted, 1)
})

test('registered TTS providers expose the same product adapter seam', async () => {
  const { createTtsAudioAdapter } = await import('../src/voice/cascade/adapters/tts.mjs')
  const adapter = createTtsAudioAdapter('breeze', { tts: { model: 'Breeze-TTS-2', sampleRate: 24000 } })
  assert.equal(adapter.kind, 'tts')
  assert.equal(adapter.capabilities.clone, true)
  assert.equal(adapter.provenance().provider, 'breeze')
  assert.equal((await adapter.check()).status, 'unverified')
})

test('registered local STT providers expose the same transcribe seam', async () => {
  const { createSttAudioAdapter } = await import('../src/voice/cascade/adapters/stt.mjs')
  const adapter = createSttAudioAdapter({
    stt: { provider: 'faster-whisper', url: 'http://localhost/transcribe', sampleRate: 16000 },
  })
  // The local plugin factory accepts fetchImpl through the recognizer options;
  // this test verifies the public adapter seam and provider metadata without
  // starting a sidecar.
  assert.equal(adapter.kind, 'stt')
  assert.equal(adapter.capabilities.longform, true)
  assert.equal(adapter.provenance().provider, 'faster-whisper')
  assert.equal((await adapter.check()).status, 'unverified')
})
