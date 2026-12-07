import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import test from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerMediaRoutes } from '../src/app/media-routes.mjs'

function fakeApp() {
  const routes = new Map()
  return {
    routes,
    post(path, handler) { routes.set(`POST ${path}`, handler) },
    get(path, handler) { routes.set(`GET ${path}`, handler) },
  }
}

function response() {
  return {
    statusCode: 200,
    payload: null,
    status(code) { this.statusCode = code; return this },
    json(payload) { this.payload = payload; return this },
  }
}

test('media routes upload a local asset and reject jobs without an orchestrator', async () => {
  const app = fakeApp()
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-media-'))
  registerMediaRoutes(app, { mediaDirectory: directory })
  const uploadResponse = response()
  await app.routes.get('POST /api/media/assets')({
    headers: { 'x-media-filename': 'clip.wav' },
    body: Buffer.from('RIFF-test'),
  }, uploadResponse)
  assert.equal(uploadResponse.statusCode, 201)
  assert.equal(await readFile(uploadResponse.payload.source_ref, 'utf8'), 'RIFF-test')

  const jobResponse = response()
  await app.routes.get('POST /api/media/jobs')({ body: {} }, jobResponse)
  assert.equal(jobResponse.statusCode, 503)
  assert.equal(jobResponse.payload.error_code, 'media_orchestrator_unavailable')
})

test('Seed Audio route saves owner-scoped outputs and exposes only generated metadata', async t => {
  const app = fakeApp()
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-seed-route-'))
  t.after(() => import('node:fs/promises').then(fs => fs.rm(directory, { recursive: true, force: true })))
  let request
  registerMediaRoutes(app, {
    outputDirectory: directory,
    seedAudioProvider: { generate: async input => {
      request = input
      return { id: 'request-1', model: 'doubao-seed-audio-1-5-261128', outputFormat: 'wav', audioConfig: { sample_rate: 44100 }, usage: { output_audio_duration: 4 }, outputs: [{ type: 'speaker', description: '主音轨', bytes: Buffer.from('RIFF-wav') }] }
    } },
  })
  const result = response()
  await app.routes.get('POST /api/media/seed-audio')({ identity: { ownerId: 'user-1' }, body: { prompt: '请说：你好', include: ['subtitles.srt', 'invalid'], output_format: 'wav' } }, result)
  assert.equal(result.statusCode, 201)
  assert.equal(result.payload.status, 'completed')
  assert.equal(result.payload.files.length, 1)
  assert.equal(request.prompt, '请说：你好')
  assert.deepEqual(request.include, ['subtitles.srt'])
  assert.equal(JSON.stringify(result.payload).includes('private-key'), false)

  const output = response()
  output.sendFile = path => { output.file = path; return output }
  await app.routes.get('GET /api/media/seed-audio/:id/output/:index')({ params: { id: result.payload.id, index: '0' }, identity: { ownerId: 'user-1' } }, output)
  assert.equal(output.statusCode, 200)
  assert.equal(await readFile(output.file, 'utf8'), 'RIFF-wav')
  const forbidden = response()
  await app.routes.get('GET /api/media/seed-audio/:id/output/:index')({ params: { id: result.payload.id, index: '0' }, identity: { ownerId: 'other-user' } }, forbidden)
  assert.equal(forbidden.statusCode, 404)
})

test('Seed Audio route validates prompts and reports missing model credentials', async () => {
  const app = fakeApp()
  registerMediaRoutes(app, { seedAudioProvider: { generate: async () => { throw Object.assign(new Error('missing'), { code: 'ark_api_key_missing' }) } } })
  const invalid = response()
  await app.routes.get('POST /api/media/seed-audio')({ body: { prompt: ' ' } }, invalid)
  assert.equal(invalid.statusCode, 400)
  const unavailableResponse = response()
  await app.routes.get('POST /api/media/seed-audio')({ body: { prompt: '你好' } }, unavailableResponse)
  assert.equal(unavailableResponse.statusCode, 503)
  assert.equal(unavailableResponse.payload.error_code, 'ark_api_key_missing')
})

test('media routes create and expose asynchronous job snapshots', async () => {
  const app = fakeApp()
  let resolveJob
  const done = new Promise(resolve => { resolveJob = resolve })
  registerMediaRoutes(app, {
    mediaDirectory: await mkdtemp(join(tmpdir(), 'qwaudio-media-')),
    mediaOrchestrator: {
      execute: async input => {
        input.onEvent?.({ type: 'media.phase.started', job: { id: input.jobId, status: 'running' } })
        resolveJob()
        return { job: { id: input.jobId, status: 'completed' } }
      },
    },
  })
  const createResponse = response()
  await app.routes.get('POST /api/media/jobs')({
    identity: { ownerId: 'local' },
    body: { source_ref: '/tmp/clip.wav', target_language: 'zh-CN', voice_profile_id: 'voice-1' },
  }, createResponse)
  assert.equal(createResponse.statusCode, 202)
  const jobId = createResponse.payload.job.id
  await done
  await new Promise(resolve => setImmediate(resolve))
  const getResponse = response()
  await app.routes.get('GET /api/media/jobs/:id')({ params: { id: jobId } }, getResponse)
  assert.equal(getResponse.payload.job.status, 'completed')
})

test('media routes expose the completed output from the remux phase', async () => {
  const app = fakeApp()
  const outputPath = '/tmp/qwaudio-media-route-output.wav'
  await writeFile(outputPath, Buffer.from('audio'))
  registerMediaRoutes(app, {
    mediaDirectory: '/tmp/qwaudio-media-route-assets',
    outputDirectory: '/tmp/qwaudio-media-route-output',
    mediaOrchestrator: {
      execute: async input => {
        assert.equal(input.outputDir, join('/tmp/qwaudio-media-route-output', input.jobId))
        input.onEvent?.({
          type: 'media.phase.completed',
          phase: 'remux',
          artifact: { outputRef: outputPath },
          job: { id: input.jobId, status: 'completed' },
        })
        return { job: { id: input.jobId, status: 'completed' }, artifacts: { output: { outputRef: outputPath } } }
      },
    },
  })
  const post = app.routes.get('POST /api/media/jobs')
  const postResponse = response()
  postResponse.sendFile = file => { postResponse.file = file; return postResponse }
  await post({
    body: { source_ref: 'voice.wav', target_language: 'zh', voice_profile_id: 'voice-1' },
    identity: { ownerId: 'owner-1' },
  }, postResponse)
  await new Promise(resolve => setImmediate(resolve))
  const output = response()
  output.sendFile = file => { output.file = file; return output }
  await app.routes.get('GET /api/media/jobs/:id/output')({ params: { id: postResponse.payload.job.id }, identity: { ownerId: 'owner-1' } }, output)
  assert.equal(output.statusCode, 200)
  assert.equal(output.file, outputPath)
})


test('transcription jobs need no target voice and retain transcript without a media output', async () => {
  const app = fakeApp()
  const transcript = { language: 'zh', segments: [{ id: 's1', startMs: 0, endMs: 1000, text: '你好' }] }
  const directories = []
  registerMediaRoutes(app, { mediaDirectory: await mkdtemp(join(tmpdir(), 'qwaudio-media-')), mediaOrchestrator: { execute: async input => {
    assert.equal(input.mode, 'transcribe')
    assert.equal(input.voiceProfileId, '')
    directories.push(input.outputDir)
    return { job: { id: input.jobId, status: 'completed', transcript } }
  } } })
  for (let index = 0; index < 2; index++) {
    const created = response()
    await app.routes.get('POST /api/media/jobs')({ body: { mode: 'transcribe', source_ref: '/tmp/input.wav' } }, created)
    assert.equal(created.statusCode, 202)
    await new Promise(resolve => setImmediate(resolve))
    const result = response()
    await app.routes.get('GET /api/media/jobs/:id')({ params: { id: created.payload.job.id } }, result)
    assert.deepEqual(result.payload.job.transcript, transcript)
  }
  assert.notEqual(directories[0], directories[1], 'concurrent jobs must not overwrite audio files')
})

test('transcription preflight route passes current config without exposing credentials', async () => {
  const app = fakeApp()
  const cascadeConfig = { stt: { provider: 'dashscope', apiKey: 'private-key' } }
  registerMediaRoutes(app, {
    mediaDirectory: await mkdtemp(join(tmpdir(), 'qwaudio-media-')),
    cascadeConfig, mediaOrchestrator: {},
    inspectReadiness: async (input, options) => {
      assert.equal(input.provider, 'configured')
      assert.equal(options.cascade, cascadeConfig)
      assert.equal(options.orchestratorAvailable, true)
      return { canSubmit: false, checks: [{ id: 'ffmpeg', status: 'blocked' }] }
    },
  })
  const res = response()
  await app.routes.get('POST /api/media/transcription/readiness')({ body: { provider: 'configured' } }, res)
  assert.equal(res.statusCode, 200)
  assert.equal(res.payload.canSubmit, false)
  assert.equal(JSON.stringify(res.payload).includes('private-key'), false)
})

test('segment regeneration uses owner-scoped persisted artifacts and a new job directory', async t => {
  const { rm } = await import('node:fs/promises')
  const directory = await mkdtemp(join(tmpdir(), 'media-regenerate-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const seen = []
  const app = fakeApp()
  const options = { mediaDirectory: directory, mediaOrchestrator: { execute: async input => {
    seen.push(input)
    return { job: { id: input.jobId, status: 'completed', sourceRef: input.sourceRef, targetLanguage: 'zh', sourceLanguage: 'en',
      quality: [{ segmentId: 's1', status: 'ok' }], review: {
        voiceProfileId: 'voice-1', synthesisOptions: { ttsProvider: 'piper' },
        artifacts: { synthesis: { segments: [{ id: 's1', audioRef: '/trusted/original.wav' }] }, translation: { segments: [{ id: 's1', targetText: 'hello' }] } },
      } } }
  } } }
  const originalRoutes = registerMediaRoutes(app, options)
  const created = response()
  await app.routes.get('POST /api/media/jobs')({ identity: { ownerId: 'alice' }, body: {
    source_ref: '/trusted/video.mp4', target_language: 'zh', voice_profile_id: 'voice-1',
    resumeArtifacts: { synthesis: 'untrusted' }, retrySegmentId: 's1', retryText: 'untrusted',
  } }, created)
  await new Promise(resolve => setImmediate(resolve))
  await originalRoutes.flush()
  assert.equal(seen[0].resumeArtifacts, undefined)
  assert.equal(seen[0].retrySegmentId, undefined)
  await originalRoutes.close()
  const recoveredApp = fakeApp()
  const recovered = registerMediaRoutes(recoveredApp, options)
  await recovered.ready
  t.after(() => recovered.close())
  const retry = recoveredApp.routes.get('POST /api/media/jobs/:id/segments/:segmentId/regenerate')
  const params = { id: created.payload.job.id, segmentId: 's1' }
  const denied = response()
  await retry({ identity: { ownerId: 'bob' }, params, body: { text: 'edit' } }, denied)
  assert.equal(denied.statusCode, 404)
  const invalid = response()
  await retry({ identity: { ownerId: 'alice' }, params, body: { text: '' } }, invalid)
  assert.equal(invalid.statusCode, 400)
  const edited = response()
  await retry({ identity: { ownerId: 'alice' }, params, body: { text: 'new text', resumeArtifacts: 'untrusted', voice_profile_id: 'wrong' } }, edited)
  assert.equal(edited.statusCode, 202)
  assert.notEqual(edited.payload.job.id, params.id)
  await new Promise(resolve => setImmediate(resolve))
  await recovered.flush()
  assert.equal(seen.length, 2)
  assert.equal(seen[1].retryText, 'new text')
  assert.equal(seen[1].ownerId, 'alice')
  assert.equal(seen[1].voiceProfileId, 'voice-1')
  assert.equal(seen[1].resumeArtifacts.synthesis.segments[0].audioRef, '/trusted/original.wav')
  assert.notEqual(seen[0].outputDir, seen[1].outputDir)
  assert.equal(recovered.jobs.get(params.id).quality[0].status, 'ok')
})
