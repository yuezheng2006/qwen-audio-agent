import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMediaJobStore } from '../src/media/media-job-store.mjs'
import { registerMediaRoutes } from '../src/app/media-routes.mjs'

async function directory(t) {
  const path = await mkdtemp(join(tmpdir(), 'lingora-recovery-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}
function app() {
  const routes = new Map()
  return { routes, get: (path, handler) => routes.set(`GET ${path}`, handler), post: (path, handler) => routes.set(`POST ${path}`, handler) }
}
function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this }, json(value) { this.payload = value; return this }, sendFile(value) { this.file = value; return this } }
}
const request = (id, ownerId = 'alice') => ({ params: { id }, identity: { ownerId }, query: {} })

test('restart preserves completed transcript and output, isolates owners, never executes jobs', async t => {
  const root = await directory(t)
  const output = join(root, 'output.wav')
  await writeFile(output, 'audio')
  const store = createMediaJobStore({ directory: join(root, '.jobs') })
  await store.ready
  const transcript = { segments: [{ text: '保留的转写', startMs: 0, endMs: 1000 }] }
  await store.save({ id: 'media_done', status: 'completed', mode: 'transcribe', transcript, options: { apiKey: 'not-to-persist' } }, 'alice', output)
  await store.save({ id: 'media_bob', status: 'completed', mode: 'transcribe' }, 'bob')
  assert.equal((await readFile(join(root, '.jobs/media_done.json'), 'utf8')).includes('not-to-persist'), false)
  let executions = 0
  const api = app()
  registerMediaRoutes(api, { mediaDirectory: root, mediaOrchestrator: { execute() { executions++ } } })
  const result = response()
  await api.routes.get('GET /api/media/jobs/:id')(request('media_done'), result)
  assert.deepEqual(result.payload.job.transcript, transcript)
  const listing = response()
  await api.routes.get('GET /api/media/jobs')(request(''), listing)
  assert.deepEqual(listing.payload.jobs.map(job => job.id), ['media_done'])
  for (const route of ['GET /api/media/jobs/:id', 'GET /api/media/jobs/:id/output', 'POST /api/media/jobs/:id/cancel']) {
    const forbidden = response()
    await api.routes.get(route)(request('media_done', 'bob'), forbidden)
    assert.equal(forbidden.statusCode, 404)
  }
  const download = response()
  await api.routes.get('GET /api/media/jobs/:id/output')(request('media_done'), download)
  assert.equal(download.file, output)
  assert.equal(executions, 0)
})

test('queued/running/paused jobs recover to durable interrupted state; terminal states remain', async t => {
  const path = await directory(t)
  const store = createMediaJobStore({ directory: path })
  await store.ready
  for (const status of ['queued', 'running', 'paused', 'completed', 'failed', 'cancelled']) {
    await store.save({ id: `media_${status}`, status, phases: [{ name: 'transcribe_aligned', status: 'running' }] }, 'alice')
  }
  const restored = createMediaJobStore({ directory: path, now: () => 1234 })
  await restored.ready
  for (const status of ['queued', 'running', 'paused']) {
    const job = restored.jobs.get(`media_${status}`)
    assert.equal(job.status, 'failed')
    assert.equal(job.errorCode, 'media_job_interrupted')
    assert.equal(job.phases[0].status, 'failed')
    assert.equal(job.updatedAt, 1234)
  }
  for (const status of ['completed', 'failed', 'cancelled']) assert.equal(restored.jobs.get(`media_${status}`).status, status)
  const again = createMediaJobStore({ directory: path, now: () => 9999 })
  await again.ready
  assert.equal(again.jobs.get('media_running').updatedAt, 1234)
})

test('corrupt and incomplete records do not erase valid records or bypass ownership', async t => {
  const path = await directory(t)
  const store = createMediaJobStore({ directory: path })
  await store.ready
  await store.save({ id: 'media_good', status: 'completed' }, 'alice')
  await writeFile(join(path, 'media_bad.json'), '{')
  await writeFile(join(path, 'media_wrong.json'), JSON.stringify({ version: 1, job: { id: 'media_wrong', status: 'completed' } }))
  await writeFile(join(path, 'media_late.json.tmp'), '{')
  const warnings = []
  const restored = createMediaJobStore({ directory: path, warn: value => warnings.push(value) })
  await restored.ready
  assert.equal(restored.jobs.size, 1)
  assert.equal(warnings.length, 2)
  assert.equal(await readFile(join(path, 'media_bad.json'), 'utf8'), '{')
})

test('cannot start billable work if initial task persistence fails', async t => {
  const path = await directory(t)
  const blocked = join(path, 'not-a-directory')
  await writeFile(blocked, 'blocked')
  let executions = 0
  const api = app()
  registerMediaRoutes(api, { jobDirectory: blocked, mediaOrchestrator: { execute() { executions++ } } })
  const result = response()
  await api.routes.get('POST /api/media/jobs')({ body: { mode: 'transcribe', source_ref: '/tmp/audio.wav' } }, result)
  assert.equal(result.statusCode, 503)
  assert.equal(result.payload.error_code, 'media_job_storage_unavailable')
  assert.equal(executions, 0)
})

test('cancelled state survives late completion and a restart', async t => {
  const root = await directory(t)
  const api = app()
  let complete, input
  const runtime = registerMediaRoutes(api, { mediaDirectory: root, mediaOrchestrator: { execute(value) {
    input = value
    return new Promise(resolve => { complete = resolve })
  } } })
  const created = response()
  await api.routes.get('POST /api/media/jobs')({ identity: { ownerId: 'alice' }, body: { mode: 'transcribe', source_ref: '/tmp/audio.wav' } }, created)
  await new Promise(resolve => setImmediate(resolve))
  const id = created.payload.job.id
  const cancelled = response()
  await api.routes.get('POST /api/media/jobs/:id/cancel')(request(id), cancelled)
  assert.equal(input.signal.aborted, true)
  input.onEvent({ job: { id, status: 'completed' } })
  complete({ job: { id, status: 'completed' } })
  await new Promise(resolve => setImmediate(resolve))
  await runtime.flush()
  const restored = createMediaJobStore({ directory: join(root, '.jobs') })
  await restored.ready
  assert.equal(restored.jobs.get(id).status, 'cancelled')
})

test('shutdown saves active tasks as interrupted without replaying them', async t => {
  const root = await directory(t)
  const api = app()
  const runtime = registerMediaRoutes(api, { mediaDirectory: root, mediaOrchestrator: { execute: async () => new Promise(() => {}) } })
  const created = response()
  await api.routes.get('POST /api/media/jobs')({ body: { mode: 'transcribe', source_ref: '/tmp/audio.wav' } }, created)
  await runtime.close()
  const restored = createMediaJobStore({ directory: join(root, '.jobs') })
  await restored.ready
  assert.equal(restored.jobs.get(created.payload.job.id).errorCode, 'media_job_interrupted')
})

test('a killed writer recovers its last synced state in a fresh process', async t => {
  const { spawn } = await import('node:child_process')
  const { once } = await import('node:events')
  const path = await directory(t)
  const moduleUrl = new URL('../src/media/media-job-store.mjs', import.meta.url).href
  const code = `import { createMediaJobStore } from ${JSON.stringify(moduleUrl)};
    const store = createMediaJobStore({ directory: process.argv[1] });
    await store.ready;
    await store.save({ id: 'media_killed', status: 'running', mode: 'transcribe' }, 'alice');
    console.log('SYNCED'); setInterval(() => {}, 1000);`
  const child = spawn(process.execPath, ['--input-type=module', '-e', code, path], { stdio: ['ignore', 'pipe', 'pipe'] })
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL') })
  const exited = once(child, 'exit')
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('writer did not sync')), 5000)
    child.stdout.once('data', () => { clearTimeout(timeout); resolve() })
    child.once('error', reject)
  })
  child.kill('SIGKILL')
  await exited
  const restored = createMediaJobStore({ directory: path })
  await restored.ready
  assert.equal(restored.jobs.get('media_killed').errorCode, 'media_job_interrupted')
})

test('a storage failure during progress aborts the task and rejects later submissions', async t => {
  const root = await directory(t)
  const api = app()
  let input, executions = 0
  const runtime = registerMediaRoutes(api, { mediaDirectory: root, mediaOrchestrator: { execute(value) {
    executions++; input = value
    return new Promise(() => {})
  } } })
  const created = response()
  const body = { mode: 'transcribe', source_ref: '/tmp/audio.wav' }
  await api.routes.get('POST /api/media/jobs')({ body }, created)
  await new Promise(resolve => setImmediate(resolve))
  await rm(join(root, '.jobs'), { recursive: true })
  await writeFile(join(root, '.jobs'), 'simulate unavailable storage')
  input.onEvent({ job: { id: input.jobId, status: 'running' } })
  await assert.rejects(runtime.flush())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(input.signal.aborted, true)
  const second = response()
  await api.routes.get('POST /api/media/jobs')({ body }, second)
  assert.equal(second.statusCode, 503)
  assert.equal(executions, 1)
})
