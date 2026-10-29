import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createMusicLibraryStore } from '../src/singing/library-store.mjs'
import { registerSingingRoutes } from '../src/singing/routes.mjs'

test('interrupted music jobs recover without resubmission and retain ownership', t => {
 const dir = mkdtempSync(join(tmpdir(), 'music-store-')); t.after(() => rmSync(dir, { recursive: true, force: true }))
 const store = createMusicLibraryStore(dir), id = randomUUID()
 store.put('job', { id, owner: 'a', status: 'running', outputs: [] })
 const restored = createMusicLibraryStore(dir)
 assert.equal(restored.get('job', id, 'a').status, 'failed')
 assert.match(restored.get('job', id, 'a').error, /不会自动/)
 assert.equal(restored.get('job', id, 'b'), null)
})

test('project versions and playable audio survive restart and cannot cross owners', async t => {
 const dir = mkdtempSync(join(tmpdir(), 'music-library-')); t.after(() => rmSync(dir, { recursive: true, force: true }))
 let calls = 0
 const start = async () => {
  const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-owner'] || 'a' }; next() })
  const runtime = registerSingingRoutes(app, { directory: dir, config: { aceUrl: 'http://127.0.0.1:8001' }, generate: async () => { calls++; return Buffer.from('RIFFsaved-audio') } })
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve))
  return { base: `http://127.0.0.1:${server.address().port}`, close: async () => { await runtime.close(); await new Promise(resolve => server.close(resolve)) } }
 }
 let instance = await start()
 const request = (path, body, owner = 'a') => fetch(instance.base + '/api/singing/' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-owner': owner }, ...(body ? { body: JSON.stringify(body) } : {}) })
 const project = (await (await request('projects', { title: '海风', lyrics: '[Verse] 海风', prompt: 'folk' })).json()).project
 const created = (await (await request('jobs', { project_id: project.id, mode: 'generate', provider: 'ace-step', lyrics: '[Verse] 海风', prompt: 'folk' })).json()).job
 for (let attempt = 0; attempt < 100; attempt++) {
  const current = (await (await request(`jobs/${created.id}`)).json()).job
  if (current.status === 'completed') break
  assert.notEqual(current.status, 'failed')
  await new Promise(resolve => setTimeout(resolve, 10))
 }
 await instance.close(); instance = await start(); t.after(() => instance.close())
 const projects = await (await request('projects')).json(); assert.equal(projects.projects[0].draft.title, '海风')
 const history = await (await request('jobs?project_id=' + project.id)).json(); assert.equal(history.jobs[0].id, created.id); assert.equal(history.jobs[0].status, 'completed'); assert.equal(history.jobs[0].input.prompt, 'folk')
 assert.equal(await (await request(`jobs/${created.id}/output`)).text(), 'RIFFsaved-audio')
 assert.equal((await request(`jobs/${created.id}/output`, null, 'b')).status, 404)
 assert.deepEqual((await (await request('projects', null, 'b')).json()).projects, [])
 assert.equal((await request('projects', { id: project.id, title: 'tamper' }, 'b')).status, 404)
 assert.equal(calls, 1)
})
