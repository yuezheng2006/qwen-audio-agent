import test from 'node:test'
import assert from 'node:assert/strict'
import { writeSongDraft } from '../src/singing/songwriter.mjs'
import { createFishCloneProvider } from '../src/voice/studio/providers/fish.mjs'
import { createVoiceStudioService } from '../src/voice/studio/service.mjs'

const wav = Buffer.from('RIFF0000WAVEdata').toString('base64')
test('song drafts validate AI output and instrumental lyrics without losing caller data', async () => {
 const input = { brief: '夏夜海风', instrumental: true }
 const fetchImpl = async (_url, options) => {
  assert.equal(JSON.parse(options.body).model, 'qwen-plus')
  return Response.json({ choices: [{ message: { content: JSON.stringify({ title: '夏夜', style: 'city pop', lyrics: 'ignored' }) } }] })
 }
 assert.deepEqual(await writeSongDraft({ writerKey: 'test' }, input, { fetchImpl }), { title: '夏夜', style: 'city pop', lyrics: '' })
 await assert.rejects(writeSongDraft({}, input, { fetchImpl }))
 await assert.rejects(writeSongDraft({ writerKey: 'test' }, input, { fetchImpl: async () => Response.json({ choices: [{ message: { content: 'null' } }] }) }))
 assert.equal(input.brief, '夏夜海风')
})
test('Fish candidates save privately with matching transcript and real WAV upload', async () => {
 const calls = []
 const provider = createFishCloneProvider({ apiKey: 'test', fetchImpl: async (url, options) => {
  calls.push(url)
  if (url.endsWith('/v1/voice-design')) return Response.json({ candidates: [{ audio_base64: wav }] })
  assert.equal(options.body.get('visibility'), 'private')
  assert.equal(options.body.get('texts'), '试听文稿')
  assert.equal(await options.body.get('voices').text(), 'RIFF0000WAVEdata')
  return Response.json({ _id: 'saved' })
 } })
 const result = await provider.design({ description: '温暖', previewText: '试听文稿' })
 assert.equal((await provider.saveDesign({ candidate: result.candidates[0], label: '声音', description: '温暖', previewText: '试听文稿' })).remoteId, 'saved')
 assert.equal(calls.length, 2)
 await assert.rejects(createFishCloneProvider({ fetchImpl: () => assert.fail('unconfigured request') }).design({}))
 await assert.rejects(createFishCloneProvider({ apiKey: 'test', fetchImpl: async () => Response.json({ candidates: [{ audio_base64: 'YWJj' }] }) }).design({}))
})
test('candidate ownership and retries never duplicate a successfully saved remote voice', async () => {
 let saves = 0; let persistFails = true
 const service = createVoiceStudioService({ catalog: {}, store: { upsert: (_owner, value) => { if (persistFails) throw new Error('disk full'); return { id: 'profile', ...value } } }, providers: { fish: {
  capabilities: () => ({ canDesign: true }), design: async () => ({ candidates: [{ audio_base64: wav }] }),
  saveDesign: async () => { saves++; return { remoteId: 'remote', targetModel: 'drama-3' } },
 } } })
 const created = await service.design('a', { provider: 'fish', label: '声音', description: '温暖女声', preview_text: '欢迎来到聆界，让我们一起听听这个新的故事。' })
 const id = created.candidates[0].id
 assert.equal((await service.saveDesignCandidate('b', id)).status, 'failed')
 assert.equal(saves, 0)
 assert.equal((await service.saveDesignCandidate('a', id)).remote_voice_id, 'remote')
 persistFails = false
 assert.equal((await service.saveDesignCandidate('a', id)).status, 'ok')
 assert.equal((await service.saveDesignCandidate('a', id)).status, 'ok')
 assert.equal(saves, 1)
})
