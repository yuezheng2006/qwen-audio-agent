import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { registerSingingRoutes } from '../src/singing/routes.mjs'
import { generateSong, convertSong, localAceUrl, singingCapabilities } from '../src/singing/providers.mjs'
const wav = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=', 'base64')
async function listen(app) { const server = app.listen(0, '127.0.0.1'); await once(server, 'listening'); return { server, url: `http://127.0.0.1:${server.address().port}` } }
async function stop(server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }

test('singing routes drive official ACE task polling and isolate upload jobs output and cancellation by owner', async t => {
  const directory = await mkdtemp(resolve(tmpdir(), 'singing-api-'))
  const ace = express(); ace.use(express.json())
  let request; let pending = false
  ace.post('/release_task', (req, res) => { request = req.body; res.json({ code: 200, data: { task_id: 'engine-job' } }) })
  ace.post('/query_result', (req, res) => { assert.deepEqual(req.body.task_id_list, ['engine-job']); res.json({ data: [{ task_id: 'engine-job', status: pending ? 0 : 1, result: JSON.stringify([{ file: '/v1/audio?path=output.wav' }]) }] }) })
  ace.get('/v1/audio', (_req, res) => res.type('wav').send(wav))
  const upstream = await listen(ace)
  const app = express(); app.use(express.raw({ type: 'application/octet-stream', limit: '65mb' })); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-owner'] || 'a' }; next() })
  const runtime = registerSingingRoutes(app, { directory, config: { aceUrl: upstream.url }, generate: (config, input, options) => generateSong(config, input, { ...options, pollMs: 5 }) })
  const gateway = await listen(app)
  t.after(async () => { await runtime.close(); await stop(gateway.server); await stop(upstream.server); await rm(directory, { recursive: true, force: true }) })
  const call = async (path, body, owner = 'a') => { const r = await fetch(gateway.url + '/api/singing' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-owner': owner }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() } }
  const created = await call('/jobs', { mode: 'generate', provider: 'ace-step', prompt: '测试流行风格', lyrics: '[Verse] 原创测试', duration: 30 })
  assert.equal(created.status, 202)
  const id = created.data.job.id
  let job
  for (let i = 0; i < 100; i++) { job = (await call(`/jobs/${id}`)).data.job; if (job.status === 'completed') break; await new Promise(r => setTimeout(r, 10)) }
  assert.equal(job.status, 'completed')
  assert.equal(request.audio_duration, 30)
  assert.equal(request.lyrics, '[Verse] 原创测试')
  assert.equal((await call(`/jobs/${id}`, null, 'b')).status, 404)
  assert.equal((await call(`/jobs/${id}/cancel`, {}, 'b')).status, 404)
  const output = await fetch(gateway.url + job.output_url + '?download=1')
  assert.match(output.headers.get('content-disposition'), /attachment/)
  assert.deepEqual(Buffer.from(await output.arrayBuffer()), wav)
  const foreign = await fetch(gateway.url + job.output_url, { headers: { 'x-owner': 'b' } }); assert.equal(foreign.status, 404)
  pending = true
  const next = (await call('/jobs', { mode: 'generate', provider: 'ace-step', prompt: '取消测试', lyrics: '[inst]', duration: 5 })).data.job
  const cancelled = await call(`/jobs/${next.id}/cancel`, {})
  assert.equal(cancelled.data.job.status, 'cancelled')
  assert.match(cancelled.data.job.notice, /可能仍在生成/)
  assert.equal((await call(`/jobs/${next.id}/output`)).status, 409)
})

test('Seed singing conversion invokes fixed offline CLI flags and cancels the actual child process', async t => {
  const directory = await mkdtemp(resolve(tmpdir(), 'singing-cli-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const script = resolve(directory, 'fake-seed.mjs')
  await writeFile(script, `import { writeFileSync } from 'node:fs'; import { join } from 'node:path'; const args=process.argv.slice(2); if(process.env.HF_HUB_OFFLINE!=='1'||args[args.indexOf('--f0-condition')+1]!=='True')process.exit(2); if(args[args.indexOf('--semi-tone-shift')+1]==='1')setInterval(()=>{},1000);else writeFileSync(join(args[args.indexOf('--output')+1],'vc.wav'),Buffer.from('${wav.toString('base64')}','base64'))`)
  const config = { python: process.execPath, script, checkpoint: script, modelConfig: script }
  assert.equal((await singingCapabilities(config)).providers.find(item => item.id === 'seed-vc').configured, true)
  const output = resolve(directory, 'output'); await mkdir(output)
  assert.deepEqual(await convertSong(config, { source: script, reference: script, semitone_shift: 0 }, { directory: output, signal: new AbortController().signal }), wav)
  const controller = new AbortController()
  const work = convertSong(config, { source: script, reference: script, semitone_shift: 1 }, { directory: output, signal: controller.signal })
  setTimeout(() => controller.abort(new Error('cancelled fixture')), 50)
  await assert.rejects(work, /cancelled fixture/)
})

test('singing provider configuration is explicit local only and does not pretend configured models are ready', async () => {
  assert.throws(() => localAceUrl('https://example.com'), /本机/)
  assert.throws(() => localAceUrl('http://user:password@localhost:8001'), /本机/)
  const missing = await singingCapabilities({})
  assert.ok(missing.providers.every(item => !item.configured && !item.available))
  const configured = await singingCapabilities({ aceUrl: 'http://127.0.0.1:8001' })
  assert.equal(configured.providers.find(item => item.id === 'ace-step').configured, true)
  assert.equal(configured.providers.find(item => item.id === 'ace-step').available, false)
})

test('singing conversion accepts only owner uploaded assets and rejects supplied filesystem paths', async t => {
  const directory = await mkdtemp(resolve(tmpdir(), 'singing-assets-'))
  const config = { python: process.execPath, script: process.execPath, checkpoint: process.execPath, modelConfig: process.execPath }
  const app = express(); app.use(express.raw({ type: 'application/octet-stream' })); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-owner'] || 'a' }; next() })
  const runtime = registerSingingRoutes(app, { directory, config, convert: async () => wav })
  const gateway = await listen(app)
  t.after(async () => { await runtime.close(); await stop(gateway.server); await rm(directory, { recursive: true, force: true }) })
  const uploaded = await fetch(gateway.url + '/api/singing/assets', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-media-filename': 'sample.wav' }, body: wav }).then(r => r.json())
  const submit = (owner, id) => fetch(gateway.url + '/api/singing/jobs', { method: 'POST', headers: { 'content-type': 'application/json', 'x-owner': owner }, body: JSON.stringify({ mode: 'convert', source_asset_id: id, reference_asset_id: id }) })
  assert.equal((await submit('b', uploaded.asset_id)).status, 404)
  assert.equal((await submit('a', '/etc/passwd')).status, 404)
  assert.equal((await submit('a', uploaded.asset_id)).status, 202)
})

test('singing download bounds apply before buffering both declared and chunked responses', async () => {
  const { readBoundedResponse } = await import('../src/singing/providers.mjs')
  await assert.rejects(readBoundedResponse(new Response('small', { headers: { 'content-length': '999' } }), 8), /超过/)
  await assert.rejects(readBoundedResponse(new Response('longer than eight'), 8), /超过/)
  assert.equal((await readBoundedResponse(new Response('safe'), 8)).toString(), 'safe')
  assert.throws(() => localAceUrl('https://localhost:8001'), /本机/)
  assert.throws(() => localAceUrl('http://localhost:8001/prefix'), /本机/)
  assert.equal(localAceUrl('http://[::1]:8001').hostname, '[::1]')
})

test('online music HTTP preserves Mureka choices and MiniMax MP3 without repeating paid submissions', async t => {
  const { generateMinimaxSong, generateMurekaSong } = await import('../src/singing/providers.mjs')
  const directory = await mkdtemp(resolve(tmpdir(), 'online-singing-'))
  const cloud = express(); cloud.use(express.json())
  const mp3 = Buffer.from('ID3-test-audio')
  let posts = 0; let failed = false
  cloud.post('/v1/music_generation', (req, res) => { posts++; assert.equal(req.body.model, 'music-3.0'); assert.equal(req.body.output_format, 'hex'); res.json({ base_resp: { status_code: failed ? 1008 : 0 }, data: { status: 2, audio: mp3.toString('hex') } }) })
  cloud.post('/v1/song/generate', (req, res) => { posts++; assert.equal(req.body.n, 2); res.json({ id: 'remote-job', status: 'queued' }) })
  cloud.get('/v1/song/query/remote-job', (_req, res) => res.json({ id: 'remote-job', status: 'succeeded', choices: [{ id: 'a', url: 'https://cdn.mureka.ai/a.mp3' }, { id: 'b', url: 'https://cdn.mureka.ai/b.mp3' }] }))
  cloud.get('/:file', (req, res) => { assert.equal(req.headers.authorization, undefined, 'never forward API key to media CDN'); res.type('mp3').send(mp3) })
  const upstream = await listen(cloud)
  const seen = []
  const fetchImpl = (raw, options) => { const url = new URL(raw); seen.push(url.origin); return fetch(upstream.url + url.pathname, options) }
  const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: 'owner' }; next() })
  const runtime = registerSingingRoutes(app, { directory, config: { minimaxKey: 'fixture-secret', minimaxRegion: 'china', murekaKey: 'fixture-secret' }, minimax: (c, i, o) => generateMinimaxSong(c, i, { ...o, fetchImpl }), mureka: (c, i, o) => generateMurekaSong(c, i, { ...o, fetchImpl, pollMs: 1 }) })
  const gateway = await listen(app)
  t.after(async () => { await runtime.close(); await stop(gateway.server); await stop(upstream.server); await rm(directory, { recursive: true, force: true }) })
  async function generate(provider, n = 1) {
    const created = await fetch(gateway.url + '/api/singing/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'generate', provider, prompt: 'original', lyrics: '[Verse] original fixture', n }) }).then(r => r.json())
    let job = created.job
    for (let i = 0; i < 100 && ['queued', 'running'].includes(job.status); i++) { await new Promise(r => setTimeout(r, 5)); job = await fetch(gateway.url + '/api/singing/jobs/' + job.id).then(r => r.json()).then(r => r.job) }
    return job
  }
  const multiple = await generate('mureka', 2)
  assert.equal(multiple.status, 'completed'); assert.equal(multiple.outputs.length, 2)
  for (const output of multiple.outputs) {
    assert.equal(output.ext, 'mp3')
    const download = await fetch(gateway.url + output.output_url + '&download=1')
    assert.match(download.headers.get('content-type'), /audio\/mpeg/)
    assert.match(download.headers.get('content-disposition'), /\.mp3/)
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), mp3)
  }
  assert.equal((await generate('minimax-music')).status, 'completed')
  failed = true
  assert.equal((await generate('minimax-music')).status, 'failed')
  assert.equal(posts, 3)
  assert.ok(seen.includes('https://api.minimax.cn'))
  assert.ok(seen.includes('https://api.mureka.cn'))
})

test('online music rejects unsafe media URLs and cancelled requests before a paid POST', async () => {
  const { murekaAudioUrl, generateMinimaxSong } = await import('../src/singing/providers.mjs')
  for (const url of ['http://cdn.mureka.ai/a', 'https://127.0.0.1/a', 'https://cdn.mureka.ai.evil.test/a', 'https://key@cdn.mureka.ai/a']) assert.throws(() => murekaAudioUrl(url))
  const controller = new AbortController(); controller.abort(new Error('cancelled'))
  let count = 0
  await assert.rejects(generateMinimaxSong({}, {}, { signal: controller.signal, fetchImpl: async () => { count++ } }), /cancelled/)
  assert.equal(count, 0)
})

test('Mureka rejects HTTP success error payloads and mismatched task identities', async () => {
  const { generateMurekaSong } = await import('../src/singing/providers.mjs')
  let count = 0
  await assert.rejects(generateMurekaSong({ murekaKey: 'fixture' }, {}, { signal: new AbortController().signal, fetchImpl: async () => { count++; return Response.json({ error: { message: 'private upstream error' } }) } }), /在线服务返回错误/)
  assert.equal(count, 1)
  count = 0
  await assert.rejects(generateMurekaSong({ murekaKey: 'fixture' }, {}, { signal: new AbortController().signal, pollMs: 1, fetchImpl: async () => Response.json(++count === 1 ? { id: 'expected', status: 'queued' } : { id: 'wrong', status: 'succeeded', choices: [] }) }), /编号不匹配/)
})

test('online paid submissions never retry HTTP errors or invalid MiniMax audio', async () => {
  const { generateMinimaxSong } = await import('../src/singing/providers.mjs')
  for (const status of [401, 429, 500]) {
    let count = 0
    await assert.rejects(generateMinimaxSong({}, {}, { signal: new AbortController().signal, fetchImpl: async () => { count++; return new Response('', { status }) } }), new RegExp(String(status)))
    assert.equal(count, 1)
  }
  let count = 0
  await assert.rejects(generateMinimaxSong({}, {}, { signal: new AbortController().signal, fetchImpl: async () => { count++; return Response.json({ base_resp: { status_code: 0 }, data: { status: 2, audio: 'not-hex' } }) } }), /无效音频编码/)
  assert.equal(count, 1)
})

test('Mureka cancellation during running stops polling and never downloads or resubmits', async () => {
  const { generateMurekaSong } = await import('../src/singing/providers.mjs')
  const controller = new AbortController()
  const calls = []
  const work = generateMurekaSong({}, {}, { signal: controller.signal, pollMs: 1, fetchImpl: async (url, options) => {
    calls.push([String(url), options.method])
    if (calls.length === 2) controller.abort(new Error('cancel during running'))
    return Response.json({ id: 'task', status: calls.length === 1 ? 'queued' : 'running' })
  } })
  await assert.rejects(work, /cancel during running/)
  await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(calls.length, 2)
  assert.equal(calls.filter(([, method]) => method === 'POST').length, 1)
  assert.ok(calls.every(([url]) => !url.includes('cdn.')))
})

test('ACE loaded models are discovered and explicit model is forwarded to generation', async t => {
  const ace = express(); ace.use(express.json())
  let selected
  ace.get('/v1/models', (_req, res) => res.json({ code: 200, data: { models: [{ name: 'base', is_default: false }, { name: 'turbo', is_default: true }] } }))
  ace.post('/release_task', (req, res) => { selected = req.body.model; res.json({ data: { task_id: 'one' } }) })
  ace.post('/query_result', (_req, res) => res.json({ data: [{ task_id: 'one', status: 1, result: [{ file: '/v1/audio?path=one.wav' }] }] }))
  ace.get('/v1/audio', (_req, res) => res.send(wav))
  const upstream = await listen(ace)
  t.after(() => stop(upstream.server))
  const config = { aceUrl: upstream.url }
  const provider = (await singingCapabilities(config)).providers.find(item => item.id === 'ace-step')
  assert.equal(provider.available, true)
  assert.deepEqual(provider.models.map(item => item.id), ['turbo', 'base'])
  await generateSong(config, { model: 'base', prompt: 'piano', lyrics: '[Instrumental]', duration: 5 }, { signal: AbortSignal.timeout(5000) })
  assert.equal(selected, 'base')
  const { inspectAce } = await import('../src/singing/providers.mjs')
  await assert.rejects(inspectAce(config, { fetchImpl: async () => new Response('{"data":{"models":[]}}') }), /尚未加载/)
})
