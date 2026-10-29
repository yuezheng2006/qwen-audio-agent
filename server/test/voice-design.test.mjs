import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { createVoiceProfileStore } from '../src/voice/studio/profile-store.mjs'
import { createVoiceStudioService } from '../src/voice/studio/service.mjs'
import { createDashScopeCloneProvider } from '../src/voice/studio/providers/dashscope.mjs'
import { createMinimaxCloneProvider } from '../src/voice/studio/providers/minimax.mjs'
import { registerVoiceRoutes } from '../src/app/voice-routes.mjs'
import { resolveAuthorVoice } from '../src/voice/studio/author-voice.mjs'

const input = { label: '故事', description: '温暖沉稳的成年女声', preview_text: '欢迎来到聆界，一起用声音讲述一个新的故事。' }

test('narration and story resolution reject unreviewed designs by profile or remote ID', () => {
 const profiles = [{ id: 'pending', source: 'design', status: 'draft', remote_voice_id: 'remote' }]
 assert.equal(resolveAuthorVoice({ profiles, profileId: 'pending', fallbackVoice: 'other' }).profile, null)
 assert.equal(resolveAuthorVoice({ profiles, voice: 'remote' }).profile, null)
 profiles[0].status = 'ready'
 assert.equal(resolveAuthorVoice({ profiles, profileId: 'pending' }).profile.id, 'pending')
})

test('design uses the latest online model and stores a pending voice before review', async t => {
 const dir = mkdtempSync(join(tmpdir(), 'design-test-')); t.after(() => rmSync(dir, { recursive: true, force: true }))
 const requests = []; let review = 'DEPLOYING'
 const provider = createDashScopeCloneProvider({ apiKey: 'fake', fetchImpl: async (_url, options) => {
  const body = JSON.parse(options.body); requests.push(body)
  return { ok: true, json: async () => ({ output: body.input.action === 'create_voice' ? { voice_id: 'design-1', preview_audio: { data: 'UklGRg==', response_format: 'wav' } } : { status: review } }) }
 } })
 const store = createVoiceProfileStore({ dir })
 const service = createVoiceStudioService({ store, catalog: { list: () => [] }, providers: new Map([['dashscope', provider]]) })
 const created = await service.design('owner-a', input)
 assert.equal(created.profile.status, 'draft'); assert.equal(created.profile.source, 'design')
 assert.equal(created.profile.targetModel, 'qwen-audio-3.1-tts-plus')
 assert.equal(requests[0].input.voice_prompt, input.description)
 assert.equal(requests[0].input.action, 'create_voice'); assert.equal(requests[0].input.url, undefined)
 assert.equal((await service.refreshDesign('owner-b', created.profile.id)).status, 'failed')
 assert.equal((await service.refreshDesign('owner-a', created.profile.id)).profile.status, 'draft')
 review = 'OK'; assert.equal((await service.refreshDesign('owner-a', created.profile.id)).profile.status, 'ready')
 store.updateStatus('owner-a', created.profile.id, { status: 'confirmed' })
 assert.equal((await service.refreshDesign('owner-a', created.profile.id)).profile.status, 'confirmed')
 const originalStatus = provider.designStatus
 provider.designStatus = async () => { throw new Error('temporary query failure') }
 assert.equal((await service.refreshDesign('owner-a', created.profile.id)).status, 'failed')
 assert.equal(store.get('owner-a', created.profile.id).remoteId, 'design-1')
 assert.equal(store.get('owner-a', created.profile.id).status, 'confirmed')
 provider.designStatus = originalStatus
 review = undefined
 assert.equal((await service.refreshDesign('owner-a', created.profile.id)).status, 'failed')
 assert.equal(store.get('owner-a', created.profile.id).status, 'confirmed')
 review = 'UNDEPLOYED'; assert.equal((await service.refreshDesign('owner-a', created.profile.id)).profile.status, 'failed')
 const before = requests.length
 assert.equal((await service.design('owner-a', { ...input, description: '' })).status, 'failed')
 assert.equal(requests.length, before)
})

test('minimax design is saved ready and keeps the selected speech model', async t => {
 const dir = mkdtempSync(join(tmpdir(), 'minimax-design-')); t.after(() => rmSync(dir, { recursive: true, force: true }))
 const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(16, 1)]).toString('hex')
 const provider = createMinimaxCloneProvider({ apiKey: 'k', groupId: '', fetchImpl: async () => ({ ok: true, json: async () => ({ voice_id: 'ttv-1', trial_audio: mp3, base_resp: { status_code: 0 } }) }) })
 const store = createVoiceProfileStore({ dir })
 const service = createVoiceStudioService({ store, catalog: { list: () => [] }, providers: new Map([['minimax', provider]]) })
 const created = await service.design('owner-a', { ...input, provider: 'minimax', target_model: 'speech-2.8-turbo' })
 assert.equal(created.status, 'ok')
 assert.equal(created.profile.status, 'ready')
 assert.equal(created.profile.targetModel, 'speech-2.8-turbo')
 assert.equal(created.preview_audio.response_format, 'mp3')
})

test('malformed or denied provider responses never create a usable voice', async () => {
 for (const response of [{ ok: false, status: 403, json: async () => ({}) }, { ok: true, json: async () => ({ output: {} }) }]) {
  const provider = createDashScopeCloneProvider({ apiKey: 'fake', fetchImpl: async () => response })
  await assert.rejects(provider.design({ label: input.label, description: input.description, previewText: input.preview_text }))
 }
})

test('unconfigured design never invokes fetch and is not reported configured', async () => {
 let calls = 0
 const provider = createDashScopeCloneProvider({ fetchImpl: () => { calls++; throw new Error('must not call') } })
 assert.equal(provider.capabilities().designConfigured, false)
 await assert.rejects(provider.design(input))
 assert.equal(calls, 0)
})

test('local persistence failure returns the created remote identity without retrying billing', async () => {
 let calls = 0
 const service = createVoiceStudioService({ store: { upsert: () => { throw new Error('disk full') } }, catalog: {}, providers: { dashscope: { capabilities: () => ({ canDesign: true }), design: async () => { calls++; return { remoteId: 'recover-me', targetModel: 'cosyvoice-v3.5-plus' } } } } })
 const result = await service.design('owner-a', input)
 assert.equal(result.error_code, 'local_persist_failed'); assert.equal(result.remote_voice_id, 'recover-me'); assert.equal(calls, 1)
})

test('design route passes authenticated owner and surfaces service failure', async t => {
 const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: 'owner-a' }; next() })
 registerVoiceRoutes(app, { voiceStudioService: { design: async (owner, value) => { assert.equal(owner, 'owner-a'); assert.equal(value.label, '故事'); return { status: 'error', user_message: '未配置' } } } })
 const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => new Promise(resolve => server.close(resolve)))
 const response = await fetch(`http://127.0.0.1:${server.address().port}/api/voice/design`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
 assert.equal(response.status, 400); assert.equal((await response.json()).error, '未配置')
})

test('preview keeps the designed voice synthesis model instead of the runtime default', async t => {
 const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.identity = { ownerId: 'owner-a' }; next() })
 let model; let status = 'ready'
 registerVoiceRoutes(app, {
  voiceStudioService: { list: () => ({ profiles: [{ id: 'design', source: 'design', status, provider: 'dashscope', remote_voice_id: 'remote', targetModel: 'cosyvoice-v3.5-plus' }] }) },
  getCascadeTts: () => ({ apiKey: 'fake', model: 'qwen-audio-3.0-tts-flash' }),
  previewCache: { has: () => false, read: () => null, write: () => ({}) },
  synthesizePreview: async options => { model = options.model; return Buffer.from('RIFF') },
 })
 const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => new Promise(resolve => server.close(resolve)))
 const response = await fetch(`http://127.0.0.1:${server.address().port}/api/voice/preview`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile_id: 'design' }) })
 assert.equal(response.status, 200); assert.equal(model, 'cosyvoice-v3.5-plus')
 status = 'draft'; model = null
 const pending = await fetch(`http://127.0.0.1:${server.address().port}/api/voice/preview`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile_id: 'design' }) })
 assert.equal(pending.status, 409); assert.equal(model, null)
})

test('selected design model reaches the provider and persisted voice; unsupported models never call upstream', async t => {
 const dir = mkdtempSync(join(tmpdir(), 'design-model-')); t.after(() => rmSync(dir, { recursive: true, force: true }))
 const requests = []
 const provider = createDashScopeCloneProvider({ apiKey: 'fake', fetchImpl: async (_url, options) => {
  requests.push(JSON.parse(options.body))
  return { ok: true, json: async () => ({ output: { voice_id: `design-${requests.length}` } }) }
 } })
 const store = createVoiceProfileStore({ dir })
 const service = createVoiceStudioService({ store, catalog: { list: () => [] }, providers: { dashscope: provider } })
 const models = service.capabilities().providers[0].design_models
 assert.equal(models[0], 'qwen-audio-3.1-tts-plus')
 assert.ok(models.includes('qwen-audio-3.1-tts-flash'))
 assert.ok(models.includes('cosyvoice-v3.5-plus'))
 for (const target_model of models) {
  const result = await service.design('owner', { ...input, target_model })
  assert.equal(result.status, 'ok')
  assert.equal(requests.at(-1).input.target_model, target_model)
  assert.equal(result.profile.targetModel, target_model)
  assert.equal(store.get('owner', result.profile.id).targetModel, target_model)
 }
 const count = requests.length
 assert.equal((await service.design('owner', { ...input, target_model: 'unsupported' })).status, 'failed')
 assert.equal(requests.length, count)
})
