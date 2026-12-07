import assert from 'node:assert/strict'
import test from 'node:test'
import { createMediaOrchestrator } from '../src/media/media-orchestrator.mjs'

test('media orchestrator executes the localizable video pipeline in order', async () => {
  const calls = []
  const events = []
  const result = await createMediaOrchestrator({
    onEvent: event => events.push(event.type),
    adapters: {
      ffmpeg: {
        inspect: async () => ({ artifactId: 'info', format: { duration: '2.4' } }),
        extractAudio: async () => ({ artifactId: 'audio', outputRef: 'audio.wav' }),
      },
      transcription: {
        transcribeAligned: async () => ({ artifactId: 'transcript', language: 'en', segments: [{ id: 's1', startMs: 0, endMs: 1200, text: 'Hello' }] }),
      },
      translation: {
        translateSegments: async input => {
          calls.push('translate')
          return { artifactId: 'translation', segments: [{ ...input.segments[0], targetText: '你好' }] }
        },
      },
      synthesis: {
        synthesizeSegments: async input => {
          assert.equal(input.ownerId, 'owner-1')
          assert.equal(input.outputDir, '/tmp/media-job')
          assert.equal(input.voiceProfileId, 'voice-1')
          return { artifactId: 'synthesis', segments: [{ id: 's1', startMs: 0, endMs: 1200, targetText: '你好', audioRef: 'dub.wav', audioDurationMs: 1100 }] }
        },
      },
      timing: {
        fitSegment: async input => ({ artifactId: 'timed_s1', outputRef: input.outputRef, startMs: 0, endMs: 1200 }),
      },
      audioCompose: {
        compose: async input => ({ artifactId: 'timeline', outputRef: input.outputRef }),
      },
      remux: {
        remux: async input => ({ artifactId: 'output', outputRef: input.outputRef }),
      },
    },
  }).execute({
    ownerId: 'owner-1', sourceRef: 'video.mp4', sourceLanguage: 'en',
    targetLanguage: 'zh-CN', voiceProfileId: 'voice-1', outputDir: '/tmp/media-job',
    synthesisOptions: { ownerId: 'wrong-owner', outputDir: '/tmp/wrong-directory', voiceProfileId: 'wrong-voice' },
  })
  assert.equal(result.job.status, 'completed')
  assert.equal(result.artifacts.output.artifactId, 'output')
  assert.equal(result.artifacts.audioTimeline.artifactId, 'timeline')
  assert.deepEqual(calls, ['translate'])
  assert.equal(events.at(-1), 'media.phase.completed')
})

test('media orchestrator records the failed phase and exposes a resumable job', async () => {
  let failure
  await assert.rejects(() => createMediaOrchestrator({
    adapters: {
      ffmpeg: { inspect: async () => { throw new Error('ffprobe unavailable') } },
    },
  }).execute({ ownerId: 'owner-1', sourceRef: 'video.mp4', targetLanguage: 'zh' }), error => {
    failure = error
    return error.job.status === 'failed' && error.job.currentPhase === 'inspect'
  })
  assert.equal(failure.job.phases[0].error, 'ffprobe unavailable')
})

test('media orchestrator returns an audio output without calling video remux', async () => {
  let remuxCalled = false
  const result = await createMediaOrchestrator({
    adapters: {
      ffmpeg: {
        inspect: async () => ({ artifactId: 'info', streams: [{ codec_type: 'audio' }], format: { duration: '1.2' } }),
        extractAudio: async () => ({ artifactId: 'audio', outputRef: 'audio.wav' }),
      },
      transcription: { transcribeAligned: async () => ({ artifactId: 'transcript', language: 'zh', segments: [{ id: 's1', startMs: 0, endMs: 1000, text: '你好' }] }) },
      translation: { translateSegments: async input => ({ artifactId: 'translation', segments: [{ ...input.segments[0], targetText: '你好' }] }) },
      synthesis: { synthesizeSegments: async () => ({ artifactId: 'synthesis', segments: [{ id: 's1', startMs: 0, endMs: 1000, targetText: '你好', audioRef: 'dub.wav', audioDurationMs: 1100 }] }) },
      timing: { fitSegment: async input => ({ artifactId: 'timed_s1', outputRef: input.outputRef, startMs: 0, endMs: 1000 }) },
      audioCompose: { compose: async input => ({ artifactId: 'timeline', outputRef: input.outputRef }) },
      remux: { remux: async () => { remuxCalled = true; throw new Error('must not remux audio') } },
    },
  }).execute({ ownerId: 'owner-1', sourceRef: 'voice.wav', sourceLanguage: 'zh', targetLanguage: 'zh', outputDir: '/tmp/media-job-audio' })
  assert.equal(result.job.status, 'completed')
  assert.equal(result.artifacts.output.kind, 'audio.dubbed')
  assert.equal(result.artifacts.output.outputRef, '/tmp/media-job-audio/dubbed.wav')
  assert.equal(remuxCalled, false)
})


test('transcription stops after ASR without requiring or invoking translation and TTS', async () => {
  const result = await createMediaOrchestrator({ adapters: {
    ffmpeg: { inspect: async () => ({ artifactId: 'info' }), extractAudio: async () => ({ artifactId: 'audio', outputRef: 'audio.wav' }) },
    transcription: { transcribeAligned: async () => ({ artifactId: 'transcript', language: 'zh', segments: [{ id: 's1', startMs: 0, endMs: 1000, text: '你好' }] }) },
    translation: { translateSegments: () => { throw new Error('transcription must never translate') } },
    synthesis: { synthesizeSegments: () => { throw new Error('transcription must never synthesize') } },
  } }).execute({ mode: 'transcribe', ownerId: 'local', sourceRef: 'input.wav', outputDir: '/tmp/lingora-transcription-test' })
  assert.equal(result.job.status, 'completed')
  assert.equal(result.job.transcript.segments[0].text, '你好')
  assert.deepEqual(result.job.phases.map(phase => phase.name), ['inspect', 'extract_audio', 'transcribe_aligned'])
  assert.equal(result.artifacts.output, undefined)
})


function durationAdapters({ duration = 2000, revisedDuration = 1100, rewriteFails = false } = {}) {
  const calls = { synthesis: [], translation: [] }
  const adapters = {
    ffmpeg: { inspect: async () => ({ artifactId: 'info', format: { duration: '3' }, streams: [{ codec_type: 'audio' }] }), extractAudio: async () => ({ artifactId: 'source', outputRef: 'source.wav' }) },
    transcription: { transcribeAligned: async () => ({ artifactId: 'transcript', language: 'en', segments: [
      { id: 's1', startMs: 0, endMs: 1000, text: 'source' },
      { id: 's2', startMs: 1500, endMs: 2500, text: 'other' },
    ] }) },
    translation: { translateSegments: async input => {
      calls.translation.push(input)
      if (input.durationRefinement && rewriteFails) throw new Error('offline')
      return { artifactId: 'translation', segments: input.segments.map(segment => ({ ...segment, sourceText: segment.text, targetText: input.durationRefinement ? 'short' : 'translation' })) }
    } },
    synthesis: { synthesizeSegments: async input => {
      calls.synthesis.push(input)
      return { artifactId: 'synthesis', segments: input.segments.map(segment => ({ ...segment, text: segment.targetText, audioRef: `${input.outputDir}/${segment.id}.wav`, audioDurationMs: input.segments.length === 1 ? revisedDuration : segment.id === 's1' ? duration : 1000 })) }
    } },
    audioCompose: { compose: async input => ({ artifactId: 'timeline', outputRef: input.outputRef }) },
  }
  return { adapters, calls }
}

test('measured overflow triggers one rewrite and resynthesis using an isolated output', async () => {
  const { createMediaTimingAdapter } = await import('../src/media/media-timing.mjs')
  const { adapters, calls } = durationAdapters()
  adapters.timing = createMediaTimingAdapter({ runCommand: async () => {} })
  const result = await createMediaOrchestrator({ adapters }).execute({ ownerId: 'local', sourceRef: 'in.wav', targetLanguage: 'zh', voiceProfileId: 'voice', outputDir: '/tmp/media-duration-test' })
  assert.equal(calls.translation.length, 2)
  assert.equal(calls.translation[1].segments[0].text, 'source')
  assert.equal(calls.translation[1].durationRefinement.actualDurationMs, 2000)
  assert.equal(calls.synthesis.length, 2)
  assert.equal(calls.synthesis[1].outputDir, '/tmp/media-duration-test/refined-1')
  assert.equal(result.job.quality[0].refinement, 'selected')
  assert.equal(result.job.review.artifacts.translation.segments[0].targetText, 'short')

  const retry = await createMediaOrchestrator({ adapters }).execute({ ownerId: 'local', sourceRef: 'in.wav', targetLanguage: 'zh', voiceProfileId: 'voice',
    outputDir: '/tmp/media-duration-retry', resumeArtifacts: result.job.review.artifacts, retrySegmentId: 's2', retryText: 'manual edit' })
  assert.equal(calls.synthesis.length, 3)
  assert.equal(calls.synthesis[2].segments.length, 1)
  assert.equal(calls.synthesis[2].segments[0].id, 's2')
  assert.equal(retry.job.review.artifacts.translation.segments[1].targetText, 'manual edit')
  assert.equal(result.job.review.artifacts.translation.segments[1].targetText, 'translation')
})

test('failed rewrite keeps fitting original; persistent overflow exposes reviewable failed job', async () => {
  const { createMediaTimingAdapter } = await import('../src/media/media-timing.mjs')
  for (const duration of [1200, 2000]) {
    const { adapters, calls } = durationAdapters({ duration, rewriteFails: true })
    let ffmpegCalls = 0
    adapters.timing = createMediaTimingAdapter({ runCommand: async () => { ffmpegCalls++ } })
    const promise = createMediaOrchestrator({ adapters }).execute({ ownerId: 'local', sourceRef: 'in.wav', targetLanguage: 'zh', voiceProfileId: 'voice', outputDir: '/tmp/media-duration-failure' })
    if (duration === 1200) {
      const result = await promise
      assert.equal(result.job.quality[0].refinement, 'failed')
      assert.equal(ffmpegCalls, 2)
    } else {
      await assert.rejects(promise, error => error.job.status === 'failed' && error.job.quality[0].status === 'overflow' && error.job.review.artifacts.synthesis.segments.length === 2)
      assert.equal(ffmpegCalls, 0)
    }
    assert.equal(calls.translation.length, 2)
  }
})
