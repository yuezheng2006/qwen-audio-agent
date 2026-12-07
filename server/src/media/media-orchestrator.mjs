import { createMediaJob } from './media-job.mjs'
import { mkdir } from 'node:fs/promises'

function clean(value, fallback = '') {
  return String(value || '').trim() || fallback
}

function requiredAdapter(adapters, name) {
  const adapter = adapters?.[name]
  if (!adapter) throw new Error(`Media adapter is unavailable: ${name}`)
  return adapter
}

export function createMediaOrchestrator({
  adapters = {},
  onEvent = null,
  now,
} = {}) {
  async function execute(input = {}) {
    const transcriptionOnly = input.mode === 'transcribe'
    const job = createMediaJob({
      id: input.jobId,
      ownerId: input.ownerId,
      sourceRef: input.sourceRef,
      sourceLanguage: input.sourceLanguage,
      targetLanguage: transcriptionOnly ? clean(input.sourceLanguage, 'auto') : input.targetLanguage,
      options: input.options,
      phases: transcriptionOnly ? ['inspect', 'extract_audio', 'transcribe_aligned'] : [
        'inspect', 'extract_audio', 'transcribe_aligned', 'translate',
        'synthesize_segments', 'fit_timing', 'remux',
      ],
      ...(now ? { now } : {}),
    })
    const emit = (type, data = {}) => {
      const event = { type, job: job.snapshot(), ...data }
      onEvent?.(event)
      input.onEvent?.(event)
    }
    const artifacts = structuredClone(input.resumeArtifacts || {})
    const quality = []
    const review = () => artifacts.synthesis ? {
      artifacts: Object.fromEntries(['inspect', 'audio', 'transcript', 'translation', 'synthesis'].map(key => [key, artifacts[key]])),
      voiceProfileId: input.voiceProfileId,
      synthesisOptions: Object.fromEntries(['ttsProvider', 'ttsVoice', 'ttsModel'].filter(key => input.synthesisOptions?.[key] !== undefined).map(key => [key, input.synthesisOptions[key]])),
    } : undefined
    const outputDir = clean(input.outputDir, 'media-output')
    try {
      await mkdir(outputDir, { recursive: true })
      input.signal?.throwIfAborted()
      job.startPhase('inspect')
      emit('media.phase.started', { phase: 'inspect' })
      artifacts.inspect ||= await requiredAdapter(adapters, 'ffmpeg').inspect(input.sourceRef, { signal: input.signal })
      job.completePhase('inspect', { artifactIds: [artifacts.inspect.artifactId] })
      emit('media.phase.completed', { phase: 'inspect', artifact: artifacts.inspect })

      input.signal?.throwIfAborted()
      job.startPhase('extract_audio')
      emit('media.phase.started', { phase: 'extract_audio' })
      artifacts.audio ||= await requiredAdapter(adapters, 'ffmpeg').extractAudio(
        input.sourceRef,
        `${outputDir}/source.wav`,
        { ...input.audioOptions, signal: input.signal },
      )
      job.completePhase('extract_audio', { artifactIds: [artifacts.audio.artifactId] })
      emit('media.phase.completed', { phase: 'extract_audio', artifact: artifacts.audio })

      input.signal?.throwIfAborted()
      job.startPhase('transcribe_aligned')
      emit('media.phase.started', { phase: 'transcribe_aligned' })
      artifacts.transcript ||= await requiredAdapter(adapters, 'transcription').transcribeAligned({
        ...(input.transcriptionOptions || {}),
        audioRef: artifacts.audio.outputRef,
        language: input.sourceLanguage,
      })
      job.completePhase('transcribe_aligned', { artifactIds: [artifacts.transcript.artifactId] })
      emit('media.phase.completed', { phase: 'transcribe_aligned', artifact: artifacts.transcript })

      input.signal?.throwIfAborted()
      if (transcriptionOnly) {
        return { job: { ...job.snapshot(), mode: 'transcribe', transcript: artifacts.transcript }, artifacts }
      }

      input.signal?.throwIfAborted()
      job.startPhase('translate')
      emit('media.phase.started', { phase: 'translate' })
      artifacts.translation ||= await requiredAdapter(adapters, 'translation').translateSegments({
        ...(input.translationOptions || {}),
        segments: artifacts.transcript.segments,
        signal: input.signal,
        sourceLanguage: artifacts.transcript.language,
        targetLanguage: input.targetLanguage,
      })
      job.completePhase('translate', { artifactIds: [artifacts.translation.artifactId] })
      emit('media.phase.completed', { phase: 'translate', artifact: artifacts.translation })

      input.signal?.throwIfAborted()
      job.startPhase('synthesize_segments')
      emit('media.phase.started', { phase: 'synthesize_segments' })
      if (input.retrySegmentId) {
        const index = artifacts.translation.segments.findIndex(segment => segment.id === input.retrySegmentId)
        if (index < 0 || !artifacts.synthesis?.segments?.[index]) throw new Error('无法找到需要重新生成的片段。')
        const revised = { ...artifacts.translation.segments[index], targetText: input.retryText }
        const retry = await requiredAdapter(adapters, 'synthesis').synthesizeSegments({
          ...(input.synthesisOptions || {}), segments: [revised], voiceProfileId: input.voiceProfileId,
          ownerId: input.ownerId, signal: input.signal, outputDir,
        })
        artifacts.translation.segments[index] = revised
        artifacts.synthesis.segments[index] = retry.segments[0]
      }
      artifacts.synthesis ||= await requiredAdapter(adapters, 'synthesis').synthesizeSegments({
        ...(input.synthesisOptions || {}),
        segments: artifacts.translation.segments,
        voiceProfileId: input.voiceProfileId,
        ownerId: input.ownerId,
        signal: input.signal,
        outputDir,
      })
      job.completePhase('synthesize_segments', { artifactIds: [artifacts.synthesis.artifactId] })
      emit('media.phase.completed', { phase: 'synthesize_segments', artifact: artifacts.synthesis })

      input.signal?.throwIfAborted()
      job.startPhase('fit_timing')
      emit('media.phase.started', { phase: 'fit_timing' })
      const timedSegments = []
      for (const [index, original] of artifacts.synthesis.segments.entries()) {
        input.signal?.throwIfAborted()
        let segment = original
        const targetDurationMs = segment.endMs - segment.startMs
        const measure = async candidate => {
          if (Number.isFinite(candidate.audioDurationMs) && candidate.audioDurationMs > 0) return candidate.audioDurationMs
          const info = await requiredAdapter(adapters, 'ffmpeg').inspect(candidate.audioRef, { signal: input.signal })
          const duration = Number(info.format?.duration) * 1000
          if (!Number.isFinite(duration) || duration <= 0) throw new Error('无法测量合成音频时长，请检查生成结果。')
          return duration
        }
        let audioDurationMs = await measure(segment)
        let refinement = 'not_needed'
        if (audioDurationMs > targetDurationMs * 1.1 && (!input.retrySegmentId || segment.id === input.retrySegmentId)) {
          refinement = 'unchanged'
          try {
            const translated = artifacts.translation.segments[index]
            const candidate = await requiredAdapter(adapters, 'translation').translateSegments({
              ...(input.translationOptions || {}),
              segments: [{ ...translated, text: translated.sourceText || artifacts.transcript.segments[index].text }],
              sourceLanguage: artifacts.transcript.language,
              targetLanguage: input.targetLanguage,
              durationRefinement: { targetDurationMs, actualDurationMs: audioDurationMs,
                suggestedLengthRatio: targetDurationMs / audioDurationMs },
              signal: input.signal,
            })
            const retryDir = `${outputDir}/refined-${index + 1}`
            await mkdir(retryDir, { recursive: true })
            const retry = await requiredAdapter(adapters, 'synthesis').synthesizeSegments({
              ...(input.synthesisOptions || {}), segments: candidate.segments,
              voiceProfileId: input.voiceProfileId, ownerId: input.ownerId,
              outputDir: retryDir, signal: input.signal,
            })
            const revised = retry.segments[0]
            const revisedDuration = await measure(revised)
            if (Math.abs(revisedDuration / targetDurationMs - 1) < Math.abs(audioDurationMs / targetDurationMs - 1)) {
              segment = revised
              audioDurationMs = revisedDuration
              refinement = 'selected'
              artifacts.translation.segments[index] = candidate.segments[0]
              artifacts.synthesis.segments[index] = revised
            }
          } catch (error) {
            input.signal?.throwIfAborted()
            if (error.name === 'AbortError') throw error
            refinement = 'failed'
          }
        }
        const record = { segmentId: segment.id, startMs: segment.startMs, endMs: segment.endMs,
          text: segment.text || segment.targetText, audioDurationMs, targetDurationMs, refinement }
        try {
          const timed = await requiredAdapter(adapters, 'timing').fitSegment({
            segment, audioRef: segment.audioRef,
            outputRef: `${outputDir}/timed-${index + 1}.wav`,
            audioDurationMs, signal: input.signal,
          })
          timedSegments.push(timed)
          quality.push({ ...record, ...timed.quality })
        } catch (error) {
          quality.push({ ...record, ...error.quality, status: error.quality?.status || 'failed' })
          throw error
        }
        emit('media.segment.quality', { quality: [...quality] })
      }
      artifacts.timing = { artifactId: 'timed_segments', kind: 'audio.timed.segments', segments: timedSegments }
      job.completePhase('fit_timing', { artifactIds: [artifacts.timing.artifactId] })
      emit('media.phase.completed', { phase: 'fit_timing', artifact: artifacts.timing })

      input.signal?.throwIfAborted()
      job.startPhase('remux')
      emit('media.phase.started', { phase: 'remux' })
      artifacts.audioTimeline = await requiredAdapter(adapters, 'audioCompose').compose({
        segments: timedSegments,
        outputRef: `${outputDir}/dubbed.wav`,
        durationMs: Number(artifacts.inspect.format?.duration) * 1_000,
      })
      const streams = Array.isArray(artifacts.inspect.streams) ? artifacts.inspect.streams : []
      const hasVideo = streams.length === 0 || streams.some(stream => stream.codec_type === 'video' || stream.type === 'video')
      artifacts.output = hasVideo
        ? await requiredAdapter(adapters, 'remux').remux({
          videoRef: input.sourceRef,
          audioRef: artifacts.audioTimeline.outputRef,
          outputRef: `${outputDir}/dubbed.mp4`,
          durationMs: Number(artifacts.inspect.format?.duration) * 1_000,
        })
        : { artifactId: 'audio_output', kind: 'audio.dubbed', outputRef: artifacts.audioTimeline.outputRef }
      job.completePhase('remux', { artifactIds: [artifacts.output.artifactId] })
      emit('media.phase.completed', { phase: 'remux', artifact: artifacts.output })
      return { job: { ...job.snapshot(), quality, review: review() }, artifacts }
    } catch (error) {
      const phase = job.snapshot().currentPhase
      if (phase) job.failPhase(phase, error.message)
      emit('media.job.failed', { phase, error: error.message })
      throw Object.assign(error, { job: { ...job.snapshot(), quality, review: review() } })
    }
  }

  return { execute }
}
