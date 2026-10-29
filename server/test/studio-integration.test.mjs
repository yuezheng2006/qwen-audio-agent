import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerVoiceRoutes } from '../src/app/voice-routes.mjs'
import { registerCapabilityRoutes } from '../src/app/capability-routes.mjs'
import { createVoiceStudioService } from '../src/voice/studio/service.mjs'
import { createVoiceProfileStore } from '../src/voice/studio/profile-store.mjs'
import { createSampleAssetStore } from '../src/voice/studio/sample-asset-store.mjs'
import { createDashScopeCloneProvider } from '../src/voice/studio/providers/dashscope.mjs'
import { synthesizeNarration } from '../src/voice/studio/narrate.mjs'
import { pcm16ToWav, synthesizeVoicePreview } from '../src/voice/studio/preview.mjs'
import { MarkdownContentStore } from '../src/voice/reader/content-store.mjs'
import { createReaderProgressStore } from '../src/voice/reader/reader-progress.mjs'
import { speakWereadScript } from '../src/voice/reader/weread/speak.mjs'

// Real loopback HTTP, routes, service, provider protocol, stores and audio
// assembly. Only remote synthesis/enrollment transport is a deterministic fixture.
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-http-'))
  const state = { review: 'DEPLOYING', fail: false, spoken: [], requests: [], persisted: [] }
  const store = createVoiceProfileStore({ dir: join(dir, 'profiles') })
  const pcm = Buffer.alloc(4800)
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(1000, i)
  const createSynthesizer = (config, { onAudio }) => ({
    async start() { if (state.fail) throw new Error('fixture provider unavailable') },
    sendText(text) { state.spoken.push({ text, voice: config.tts.voice }); onAudio(pcm) },
    async finish() {},
  })
  const app = express()
  app.use(express.json({ limit: '8mb' }))
  app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-test-owner'] || 'owner-a' }; next() })
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }) })
  const base = `http://127.0.0.1:${server.address().port}`
  const sampleAssetStore = createSampleAssetStore({ directory: join(dir, 'samples'), publicBaseUrl: base })
  const provider = createDashScopeCloneProvider({ apiKey: 'fixture-key', fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body); state.requests.push(body)
    if (state.fail) return { ok: false, status: 503, json: async () => ({}) }
    if (body.input.url) {
      const response = await fetch(body.input.url)
      assert.equal(response.status, 200)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), pcm16ToWav(pcm, 24000))
    }
    return { ok: true, json: async () => ({ output: body.input.action === 'query_voice' ? { status: state.review } : { voice_id: `remote-${state.requests.length}` } }) }
  } })
  const tts = { provider: 'dashscope', apiKey: 'fixture-key', voice: 'fallback', model: 'fixture-model', sampleRate: 24000 }
  const service = createVoiceStudioService({ store, catalog: { list: () => [] }, providers: new Map([['dashscope', provider]]), sampleAssetStore, getActiveCascade: () => tts, persistCascadeTts: async value => state.persisted.push(value) })
  registerVoiceRoutes(app, { voiceStudioService: service, sampleAssetStore, voiceProfileDir: join(dir, 'profiles'), getCascadeTts: () => tts, synthesizePreview: options => synthesizeVoicePreview({ ...options, createSynthesizer }), synthesizeNarrationFn: options => synthesizeNarration({ ...options, createSynthesizer }) })
  const contentStore = new MarkdownContentStore({ contentDir: join(dir, 'books') })
  const progressPath = join(dir, 'progress.json')
  registerCapabilityRoutes(app, { contentStore, readerProgressStore: createReaderProgressStore({ filePath: progressPath }), resolveCascade: () => ({ tts }), speakScript: options => speakWereadScript({ ...options, createSynthesizer }) })
  async function request(path, body, method = 'POST', owner = 'owner-a') {
    const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', accept: 'application/json', 'x-test-owner': owner }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    return { status: response.status, headers: response.headers, data: response.headers.get('content-type')?.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) }
  }
  const ready = store.upsert('owner-a', { provider: 'dashscope', remoteId: 'narrator', label: '旁白', status: 'ready' })
  return { dir, state, store, ready, request, progressPath, sample: `data:audio/wav;base64,${pcm16ToWav(pcm, 24000).toString('base64')}` }
}

test('workbench HTTP narrates persisted voice into aligned WAV and recovers after provider failure', async t => {
  const { request, ready, state } = await fixture(t)
  assert.equal((await request('/api/voice/narrate', { text: '' })).status, 400)
  state.fail = true
  assert.equal((await request('/api/voice/narrate', { text: '重试。', profile_id: ready.id })).status, 500)
  state.fail = false
  const result = await request('/api/voice/narrate', { text: '第一句。第二句！', profile_id: ready.id })
  assert.equal(result.status, 200)
  assert.equal(Buffer.from(result.data.audio_base64, 'base64').toString('ascii', 0, 4), 'RIFF')
  assert.equal(result.data.report.alignment.unitCount, 2)
  assert.equal(result.data.report.voice, 'narrator')
  assert.ok(result.data.report.alignment.segments[1].startMs > result.data.report.alignment.segments[0].endMs)
})

test('library HTTP edits persist across store reload and remain owner isolated', async t => {
  const { request, ready, dir, state } = await fixture(t)
  assert.equal((await request(`/api/voice/profiles/${ready.id}`, { favorite: true, tags: ['中文'] }, 'PATCH')).status, 200)
  assert.equal(createVoiceProfileStore({ dir: join(dir, 'profiles') }).get('owner-a', ready.id).favorite, true)
  assert.equal((await request(`/api/voice/profiles/${ready.id}/preview`, undefined, 'GET')).status, 404)
  const preview = await request('/api/voice/preview', { profile_id: ready.id })
  assert.equal(preview.status, 200)
  const synthesized = state.spoken.length
  const downloaded = await request(`/api/voice/profiles/${ready.id}/preview?download=true`, undefined, 'GET')
  assert.deepEqual(downloaded.data, preview.data)
  assert.match(downloaded.headers.get('content-disposition'), /^attachment;/)
  assert.equal((await request('/api/voice/preview', { profile_id: ready.id })).status, 200)
  assert.equal(state.spoken.length, synthesized)
  assert.equal((await request('/api/voice/profiles?favorite=true&tag=中文', undefined, 'GET')).data.profiles.length, 1)
  assert.equal((await request(`/api/voice/profiles/${ready.id}`, { favorite: false }, 'PATCH', 'owner-b')).status, 404)
  assert.equal((await request(`/api/voice/profiles/${ready.id}`, undefined, 'DELETE')).status, 200)
  assert.equal((await request('/api/voice/profiles', undefined, 'GET')).data.profiles.length, 0)
})

test('design HTTP preserves pending identity through review failure then enables narration', async t => {
  const { request, state, store } = await fixture(t)
  const input = { label: '设计旁白', description: '沉稳温柔的中文女声', preview_text: '欢迎来到聆界，让我们一起讲述一个温暖的新故事。' }
  assert.equal((await request('/api/voice/design', { ...input, description: '' })).status, 400)
  const created = await request('/api/voice/design', input)
  assert.equal(created.status, 200)
  const id = created.data.profile.id
  assert.equal((await request('/api/voice/narrate', { text: '尚未审核。', profile_id: id })).status, 404)
  state.fail = true
  assert.equal((await request(`/api/voice/design/${id}/status`, {})).status, 400)
  assert.equal(store.get('owner-a', id).status, 'draft')
  state.fail = false; state.review = 'OK'
  assert.equal((await request(`/api/voice/design/${id}/status`, {})).data.profile.status, 'ready')
  const narration = await request('/api/voice/narrate', { text: '现在可以朗读。', profile_id: id })
  assert.equal(narration.status, 200)
  assert.equal(narration.data.report.model, 'qwen-audio-3.1-tts-plus')
})

test('clone HTTP publishes sample to provider then selects voice and rejects invalid samples', async t => {
  const { request, sample, state, store } = await fixture(t)
  assert.equal((await request('/api/voice/clone', {})).status, 400)
  assert.equal((await request('/api/voice/clone', { sample_data_url: 'invalid' })).status, 400)
  assert.equal(state.requests.length, 0)
  state.fail = true
  assert.equal((await request('/api/voice/clone', { sample_data_url: sample })).status, 400)
  assert.ok(store.list('owner-a').some(profile => profile.status === 'failed'))
  state.fail = false
  const cloned = await request('/api/voice/clone', { sample_data_url: sample, label: '我的克隆' })
  assert.equal(cloned.status, 200)
  assert.equal(cloned.data.profile.status, 'ready')
  const selected = await request('/api/voice/confirm', { profile_id: cloned.data.profile.id, restart: false })
  assert.equal(selected.status, 200)
  assert.equal(state.persisted[0].voice, cloned.data.profile.remote_voice_id)
})

test('story HTTP resolves speakers before synthesis and merges real narration timelines', async t => {
  const { request, ready, store, state } = await fixture(t)
  const second = store.upsert('owner-a', { provider: 'dashscope', remoteId: 'actor', status: 'ready' })
  const segments = [{ speaker: '旁白', profile_id: ready.id, text: '故事开始。' }, { speaker: '主角', profile_id: second.id, text: '你好！' }]
  assert.equal((await request('/api/voice/story', { segments: [segments[0], { ...segments[1], text: '' }] })).status, 400)
  assert.equal(state.spoken.length, 0)
  const result = await request('/api/voice/story', { segments })
  assert.equal(result.status, 200)
  assert.deepEqual(result.data.segments.map(segment => segment.speaker), ['旁白', '主角'])
  assert.deepEqual(state.spoken.map(item => item.voice), ['narrator', 'actor'])
  assert.ok(result.data.segments[1].startMs > result.data.segments[0].endMs)
  assert.equal(Buffer.from(result.data.audio_base64, 'base64').toString('ascii', 0, 4), 'RIFF')
})

test('reading HTTP imports chapters speaks stored text and persists owner scoped progress', async t => {
  const { request, state, progressPath } = await fixture(t)
  assert.equal((await request('/api/content/import', {})).status, 400)
  const imported = await request('/api/content/import', { title: '测试读物', markdown: '# 第一章 开始\n\n春天来了。\n\n# 第二章 继续\n\n故事继续。' })
  assert.equal(imported.status, 200)
  const books = (await request('/api/content/books', undefined, 'GET')).data.books
  assert.equal(books.length, 1)
  assert.equal(books[0].chapters.length, 2)
  const id = books[0].chapters[0].id
  assert.equal((await request('/api/content/speak', { content_id: 'missing' })).status, 404)
  state.fail = true
  assert.equal((await request('/api/content/speak', { content_id: id })).status, 503)
  state.fail = false
  const audio = await request('/api/content/speak', { content_id: id })
  assert.equal(audio.status, 200)
  assert.equal(audio.data.toString('ascii', 0, 4), 'RIFF')
  assert.ok(state.spoken.some(item => item.text.includes('春天来了')))
  const beforeCache = state.spoken.length
  const cached = await request('/api/content/speak', { content_id: id })
  assert.equal(cached.status, 200)
  assert.equal(state.spoken.length, beforeCache)
  const listed = (await request('/api/content/books', undefined, 'GET')).data.books[0]
  assert.equal(listed.generatedCount, 1)
  assert.equal(listed.chapters[0].audio.ready, true)
  const zip = await request('/api/content/export', { slug: listed.slug, format: 'zip' })
  assert.equal(zip.status, 200)
  assert.equal(zip.data.toString('ascii', 0, 2), 'PK')
  assert.equal((await request('/api/content/progress', { contentId: id, index: 1, total: 2 }, 'PUT')).status, 200)
  assert.equal(createReaderProgressStore({ filePath: progressPath }).get('owner-a', id).index, 1)
  assert.equal((await request(`/api/content/progress?contentId=${id}`, undefined, 'GET', 'owner-b')).data.cursor, null)
})
