import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import test from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDefaultMediaRuntime } from '../src/media/media-runtime.mjs'

const config = {
  cascade: {
    stt: { provider: 'local-test', sampleRate: 16_000 },
    llm: { model: 'local-test', baseUrl: 'http://local.test', apiKey: 'test', maxTokens: 100 },
    tts: { provider: 'local-test', model: 'local-test', voice: 'default', sampleRate: 24_000 },
  },
}

test('default media runtime keeps STT, translation, and TTS replaceable', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'qwaudio-runtime-'))
  const sampleWav = Buffer.alloc(44 + 3_200)
  sampleWav.write('RIFF', 0)
  sampleWav.writeUInt32LE(sampleWav.length - 8, 4)
  sampleWav.write('WAVEfmt ', 8)
  sampleWav.writeUInt32LE(16, 16)
  sampleWav.writeUInt16LE(1, 20)
  sampleWav.write('data', 36)
  sampleWav.writeUInt32LE(16_000, 24)
  sampleWav.writeUInt16LE(1, 22)
  sampleWav.writeUInt16LE(16, 34)
  sampleWav.writeUInt32LE(3_200, 40)
  const source = join(outputDir, 'source.wav')
  const output = join(outputDir, 'synth-1.wav')
  const runtime = createDefaultMediaRuntime({
    config,
    voiceStudioService: { list: () => ({ profiles: [{ id: 'voice-1', status: 'ready', provider: 'local-test', targetModel: 'local-test', remote_voice_id: 'local' }] }) },
    createRecognizerImpl: () => ({
      start: async () => {}, sendAudio: () => {}, finish: async () => 'hello', abort: () => {},
    }),
    streamChatImpl: async () => ({ text: '["你好"]' }),
    createSynthesizerImpl: (_config, { onAudio }) => ({
      start: async () => {}, sendText: () => onAudio(Buffer.alloc(1_600)), finish: async () => {}, abort: () => {},
    }),
  })
  await import('node:fs/promises').then(fs => fs.writeFile(source, sampleWav))
  const transcript = await runtime.adapters.transcription.transcribeAligned({ audioRef: source, language: 'en' })
  assert.equal(transcript.segments[0].text, 'hello')
  const translation = await runtime.adapters.translation.translateSegments({ segments: transcript.segments, sourceLanguage: 'en', targetLanguage: 'zh-CN' })
  assert.equal(translation.segments[0].targetText, '你好')
  const synthesis = await runtime.adapters.synthesis.synthesizeSegments({ segments: translation.segments, voiceProfileId: 'voice-1', ownerId: 'local', outputDir })
  assert.equal(synthesis.segments[0].audioRef, output)
  assert.equal(synthesis.segments[0].audioDurationMs, 33)
  assert.equal((await readFile(output)).subarray(0, 4).toString(), 'RIFF')
})

test('media ASR reads PCM after metadata chunks rather than assuming a 44-byte header', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'lingora-wav-'))
  const format = Buffer.alloc(24)
  format.write('fmt '); format.writeUInt32LE(16, 4); format.writeUInt16LE(1, 8)
  format.writeUInt16LE(1, 10); format.writeUInt32LE(16000, 12); format.writeUInt32LE(32000, 16)
  format.writeUInt16LE(2, 20); format.writeUInt16LE(16, 22)
  const metadata = Buffer.from('LIST\x04\x00\x00\x00INFO', 'binary')
  const pcm = Buffer.alloc(3200, 7)
  const data = Buffer.alloc(8); data.write('data'); data.writeUInt32LE(pcm.length, 4)
  const header = Buffer.alloc(12); header.write('RIFF'); header.write('WAVE', 8)
  const wav = Buffer.concat([header, format, metadata, data, pcm]); wav.writeUInt32LE(wav.length - 8, 4)
  const source = join(directory, 'metadata.wav')
  await import('node:fs/promises').then(fs => fs.writeFile(source, wav))
  let received
  const runtime = createDefaultMediaRuntime({ config, createRecognizerImpl: () => ({
    start: async () => {}, sendAudio: value => { received = value }, finish: async () => '你好', abort() {},
  }) })
  const result = await runtime.adapters.transcription.transcribeAligned({ audioRef: source })
  assert.deepEqual(received, pcm)
  assert.equal(result.segments[0].endMs, 100)
})

test('system media voice requires no cloud profile and mismatched provider is rejected', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'lingora-native-media-'))
  let selected
  const runtime = createDefaultMediaRuntime({ config,
    voiceStudioService: { list: () => ({ profiles: [{ id: 'cloud', status: 'ready', provider: 'dashscope', remote_voice_id: 'cloud-voice' }, { id: 'pending', status: 'draft', provider: 'dashscope', remote_voice_id: 'draft-voice' }] }) },
    createSynthesizerImpl: (settings, { onAudio }) => {
      selected = settings.tts
      return { start: async () => {}, sendText: () => onAudio(Buffer.alloc(100)), finish: async () => {}, abort() {} }
    },
  })
  const segments = [{ id: 's1', startMs: 0, endMs: 1000, text: '你好', targetText: '你好' }]
  await runtime.adapters.synthesis.synthesizeSegments({ segments, voiceProfileId: 'system-default', ttsProvider: 'macos-say', outputDir })
  await assert.rejects(runtime.adapters.synthesis.synthesizeSegments({ segments, voiceProfileId: 'pending', ttsProvider: 'dashscope', outputDir }), /尚未就绪/)
  assert.equal(selected.provider, 'macos-say'); assert.equal(selected.voice, 'auto')
  await assert.rejects(runtime.adapters.synthesis.synthesizeSegments({ segments, voiceProfileId: 'cloud', ttsProvider: 'voicebox', outputDir }), /不匹配/)
})

test('configured media transcription aborts pending recognition and rejects late empty results', async t => {
  const { writeFile, rm } = await import('node:fs/promises')
  const directory = await mkdtemp(join(tmpdir(), 'lingora-cancel-asr-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const wav = Buffer.alloc(46)
  wav.write('RIFF'); wav.writeUInt32LE(38, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(2, 40)
  const source = join(directory, 'sample.wav'); await writeFile(source, wav)
  for (const phase of ['start', 'finish']) {
    let release, entered, aborts = 0, sends = 0
    const ready = new Promise(resolve => { entered = resolve })
    const pending = new Promise(resolve => { release = resolve })
    const runtime = createDefaultMediaRuntime({ config, createRecognizerImpl: () => ({
      start: () => { if (phase === 'start') { entered(); return pending } return Promise.resolve() },
      sendAudio: () => { sends++ },
      finish: () => { entered(); return pending },
      abort: () => { aborts++ },
    }) })
    const controller = new AbortController()
    const result = runtime.adapters.transcription.transcribeAligned({ audioRef: source, signal: controller.signal })
    await ready
    controller.abort()
    await assert.rejects(result, { name: 'AbortError' })
    assert(aborts > 0)
    release('')
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(sends, phase === 'start' ? 0 : 1)
  }
})


test('duration refinement sends original text, existing translation, timing and cancellation to LLM', async () => {
  let request
  const controller = new AbortController()
  const runtime = createDefaultMediaRuntime({ config, streamChatImpl: async (_config, input) => {
    request = input
    return { text: '["短译文"]' }
  } })
  const result = await runtime.adapters.translation.translateSegments({
    segments: [{ id: 's1', startMs: 0, endMs: 1000, text: 'original source', targetText: 'existing translation' }],
    sourceLanguage: 'en', targetLanguage: 'zh', durationRefinement: { targetDurationMs: 1000, actualDurationMs: 2000 }, signal: controller.signal,
  })
  assert.equal(result.segments[0].targetText, '短译文')
  assert.equal(request.signal, controller.signal)
  const payload = JSON.parse(request.messages[1].content)
  assert.deepEqual(payload.segments, [{ sourceText: 'original source', currentTranslation: 'existing translation' }])
  assert.equal(payload.durationRefinement.actualDurationMs, 2000)
  controller.abort()
  await assert.rejects(runtime.adapters.translation.translateSegments({
    segments: [{ id: 's1', startMs: 0, endMs: 1000, text: 'source' }], sourceLanguage: 'en', targetLanguage: 'zh', signal: controller.signal,
  }), { name: 'AbortError' })
})
