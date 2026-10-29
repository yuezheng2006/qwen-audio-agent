import test from 'node:test'
import assert from 'node:assert/strict'
import { localPreviewIdentity, generateCurrentPreview } from '../src/local-preview-identity.js'
const model = { id: 'clone', family: 'qwen3_tts', variant: 'base' }
const draft = { text: '这是新文稿。', referencePath: '/reference/a.wav', referenceText: '原始录音。', language: 'zh' }

test('preview identity binds model, sample, reference text and narration', () => {
  const original = localPreviewIdentity(model, draft)
  assert.ok(original)
  for (const patch of [{ text: '新内容' }, { referencePath: '/reference/b.wav' }, { referenceText: '修改原文' }]) {
    assert.notEqual(localPreviewIdentity(model, { ...draft, ...patch }), original)
  }
  assert.notEqual(localPreviewIdentity({ ...model, id: 'other-model' }, draft), original)
  assert.equal(localPreviewIdentity(model, { ...draft, referenceName: '显示名称' }), original)
})
test('invalid drafts hide old preview instead of throwing during render', () => {
  assert.equal(localPreviewIdentity(model, { ...draft, referencePath: '' }), '')
  assert.equal(localPreviewIdentity(model, { ...draft, text: '' }), '')
  assert.equal(localPreviewIdentity(null, null), '')
})
test('generation finishing after input changes does not publish stale audio', async () => {
  let finish
  let current = 'original'
  const result = generateCurrentPreview({
    identity: current, generate: () => new Promise(resolve => { finish = resolve }),
    isCurrent: key => key === current,
    publish() { assert.fail('stale result must not create an audio URL') },
  })
  current = 'changed'
  finish(new Blob(['audio']))
  assert.equal(await result, false)
})
test('current generation publishes exactly its audio; cancelled generation does not', async () => {
  const blob = new Blob(['audio'])
  let published
  assert.equal(await generateCurrentPreview({ identity: 'current', generate: async () => blob,
    isCurrent: () => true, publish: value => { published = value } }), true)
  assert.equal(published, blob)
  assert.equal(await generateCurrentPreview({ identity: 'current', generate: async () => blob,
    isCurrent: () => false, publish() { assert.fail('cancelled') } }), false)
})
