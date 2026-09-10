import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import express from 'express'
import { registerMediaRoutes } from '../../server/src/app/media-routes.mjs'
import { createDefaultMediaRuntime } from '../../server/src/media/media-runtime.mjs'
import { createMediaOrchestrator } from '../../server/src/media/media-orchestrator.mjs'

const exec = promisify(execFile)
const ffmpeg = process.env.FFMPEG_BIN || 'ffmpeg'
const ffprobe = process.env.FFPROBE_BIN || 'ffprobe'
const config = { cascade: { stt: { provider: 'fixture', sampleRate: 16000 }, llm: {}, tts: { provider: 'fixture', voice: 'fixture', sampleRate: 24000 } } }
const runCommand = (command, args, options) => exec(command === 'ffmpeg' ? ffmpeg : command === 'ffprobe' ? ffprobe : command, args, { timeout: 15000, maxBuffer: 8 * 1024 * 1024, ...options })

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'lingora-media-integration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const video = join(root, 'source.mp4')
  await runCommand('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:r=10:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=1', '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', video])
  const calls = { asr: 0, llm: 0, tts: 0, aborted: 0 }
  let rejectAsr = false
  const runtime = createDefaultMediaRuntime({ config, runCommand,
    voiceStudioService: { list: () => ({ profiles: [{ id: 'voice-1', provider: 'fixture', remote_voice_id: 'fixture', status: 'ready' }] }) },
    createRecognizerImpl: () => ({ start: async () => {}, sendAudio(pcm) { assert.ok(pcm.length > 16000); calls.asr++ }, finish: async () => { if (rejectAsr) throw new Error('fixture ASR unavailable'); return '你好，这是集成测试。' }, abort() { calls.aborted++ } }),
    streamChatImpl: async () => { calls.llm++; return { text: '["Hello, integration test."]' } },
    createSynthesizerImpl: (_config, { onAudio }) => ({ start: async () => {}, sendText(text) { assert.match(text, /Hello/); calls.tts++; const pcm = Buffer.alloc(48000); for (let i = 0; i < 24000; i++) pcm.writeInt16LE(Math.round(Math.sin(i / 12) * 5000), i * 2); onAudio(pcm) }, finish: async () => {}, abort() {} }),
  })
  const app = express()
  app.use('/api/media/assets', express.raw({ type: 'application/octet-stream', limit: '2mb' }))
  app.use(express.json())
  app.use((req, _res, next) => { req.identity = { ownerId: 'test-owner' }; next() })
  registerMediaRoutes(app, { mediaOrchestrator: createMediaOrchestrator(runtime), mediaDirectory: join(root, 'assets'), outputDirectory: join(root, 'output') })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) })
  const base = `http://127.0.0.1:${server.address().port}`
  const upload = await fetch(`${base}/api/media/assets`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-media-filename': encodeURIComponent('中文样片.mp4') }, body: await readFile(video) })
  assert.equal(upload.status, 201)
  const source = await upload.json()
  async function submit(body) {
    const res = await fetch(`${base}/api/media/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source_ref: source.source_ref, ...body }) })
    assert.equal(res.status, 202)
    return (await res.json()).job.id
  }
  async function wait(id) {
    for (let i = 0; i < 150; i++) {
      const job = await fetch(`${base}/api/media/jobs/${id}`).then(r => r.json()).then(r => r.job)
      if (['completed', 'failed'].includes(job.status)) return job
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    assert.fail('media job did not settle')
  }
  return { base, root, calls, submit, wait, rejectAsr(value) { rejectAsr = value } }
}

test('media.transcription HTTP upload uses real FFmpeg and returns text without LLM or TTS', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const ids = await Promise.all([f.submit({ mode: 'transcribe' }), f.submit({ mode: 'transcribe' })])
  for (const id of ids) {
    const job = await f.wait(id)
    assert.equal(job.status, 'completed', job.error)
    assert.equal(job.transcript.segments[0].text, '你好，这是集成测试。')
    assert.ok(job.transcript.segments[0].endMs >= 900)
    assert.deepEqual(job.phases.map(p => p.name), ['inspect', 'extract_audio', 'transcribe_aligned'])
    assert.ok((await readFile(join(f.root, 'output', id, 'source.wav'))).length > 16000)
    assert.equal((await fetch(`${f.base}/api/media/jobs/${id}/output`)).status, 404)
  }
  assert.equal(f.calls.llm, 0); assert.equal(f.calls.tts, 0); assert.equal(f.calls.aborted, 2)
})

test('media.dubbing HTTP pipeline downloads a playable remux and recovers after ASR failure', { timeout: 30000 }, async t => {
  const f = await fixture(t)
  const input = { mode: 'dub', source_language: 'zh-CN', target_language: 'en', voice_profile_id: 'voice-1' }
  f.rejectAsr(true)
  const failed = await f.wait(await f.submit(input))
  assert.equal(failed.status, 'failed'); assert.equal(failed.currentPhase, 'transcribe_aligned')
  assert.equal(f.calls.tts, 0)
  f.rejectAsr(false)
  const id = await f.submit(input)
  const job = await f.wait(id)
  assert.equal(job.status, 'completed', job.error)
  assert.ok(job.phases.every(p => p.status === 'completed'))
  const output = await fetch(`${f.base}/api/media/jobs/${id}/output`)
  assert.equal(output.status, 200)
  const bytes = Buffer.from(await output.arrayBuffer())
  const disk = await readFile(join(f.root, 'output', id, 'dubbed.mp4'))
  assert.deepEqual(bytes, disk)
  const info = JSON.parse((await runCommand('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', join(f.root, 'output', id, 'dubbed.mp4')])).stdout)
  assert.ok(info.streams.some(s => s.codec_type === 'video'))
  assert.ok(info.streams.some(s => s.codec_type === 'audio'))
  assert.ok(Number(info.format.duration) >= 0.9 && Number(info.format.duration) <= 1.2)
  assert.equal(f.calls.llm, 1); assert.equal(f.calls.tts, 1)
})
