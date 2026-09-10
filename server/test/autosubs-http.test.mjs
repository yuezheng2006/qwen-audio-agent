import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtemp, writeFile, access, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { registerMediaRoutes } from '../src/app/media-routes.mjs'
import { createMediaOrchestrator } from '../src/media/media-orchestrator.mjs'
import { createMediaFfmpegAdapter } from '../src/media/media-ffmpeg.mjs'
import { createAutoSubsTranscriptionAdapter } from '../src/media/autosubs-transcription.mjs'

test('AutoSubs HTTP cancellation terminates isolated CLI and cannot be invoked by another owner', { timeout: 20000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'autosubs-http-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const started = join(directory, 'started'), stopped = join(directory, 'stopped')
  const command = join(directory, 'autosubs')
  await writeFile(command, `#!${process.execPath}\nconst fs=require('node:fs');fs.writeFileSync(${JSON.stringify(started)},'ready');process.on('SIGTERM',()=>{fs.writeFileSync(${JSON.stringify(stopped)},'stopped');process.exit(0)});setInterval(()=>{},1000)`, { mode: 0o700 })
  const source = join(directory, 'source.wav')
  await promisify(execFile)('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', '0.2', source])
  const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-owner'] || 'one' }; next() })
  registerMediaRoutes(app, { mediaDirectory: directory, outputDirectory: join(directory, 'output'), mediaOrchestrator: createMediaOrchestrator({ adapters: { ffmpeg: createMediaFfmpegAdapter({ runCommand: promisify(execFile) }), transcription: createAutoSubsTranscriptionAdapter({ command }) } }) })
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve))
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) })
  const base = `http://127.0.0.1:${server.address().port}`
  const response = await fetch(`${base}/api/media/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'transcribe', source_ref: source, source_language: 'auto', transcription_options: { allowModelDownload: true } }) })
  assert.equal(response.status, 202)
  const { job } = await response.json()
  for (let count = 0; count < 100; count++) { try { await access(started); break } catch { await new Promise(resolve => setTimeout(resolve, 30)) } }
  await access(started)
  assert.equal((await fetch(`${base}/api/media/jobs/${job.id}/cancel`, { method: 'POST', headers: { 'x-owner': 'two' } })).status, 404)
  const cancelled = await fetch(`${base}/api/media/jobs/${job.id}/cancel`, { method: 'POST' }).then(result => result.json())
  assert.equal(cancelled.job.status, 'cancelled')
  for (let count = 0; count < 100; count++) { try { await access(stopped); break } catch { await new Promise(resolve => setTimeout(resolve, 30)) } }
  await access(stopped)
  assert.equal((await fetch(`${base}/api/media/jobs/${job.id}`).then(result => result.json())).job.status, 'cancelled')
})
