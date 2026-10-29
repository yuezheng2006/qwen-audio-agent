import test from 'node:test'
import assert from 'node:assert/strict'
import { TRANSCRIPTION_DRAFT_KEY, readTranscriptionDraft, saveTranscriptionDraft } from '../src/transcription-draft.js'

const study = { notes: [{ startMs: 1000, quote: '原文', text: '理解' }], draft: '未写完', anchor: { startMs: 1000, quote: '原文' } }
test('draft restores edits and pending notes without media paths or blob objects', () => {
  const data = new Map()
  const storage = { setItem: (k, v) => data.set(k, v), getItem: k => data.get(k) }
  saveTranscriptionDraft(storage, { id: 'job1', filename: '录音.wav', file: { path: '/private/file' }, transcript: { secret: true } }, [{ startMs: 1000, endMs: 2000, text: '校对后' }], study)
  const { draft } = readTranscriptionDraft(storage)
  assert.equal(draft.edits[0].text, '校对后')
  assert.deepEqual(draft.study, study)
  assert.deepEqual(draft.completed, { id: 'job1', filename: '录音.wav' })
  assert.equal(data.get(TRANSCRIPTION_DRAFT_KEY).includes('/private'), false)
})
test('corrupt or unavailable browser storage is reported, not silently treated as saved', () => {
  for (const raw of ['{', '{"version":2}', JSON.stringify({ version: 1, completed: { id: 'j' }, edits: [], study: { notes: [null] } })]) {
    const result = readTranscriptionDraft({ getItem: () => raw })
    assert.equal(result.draft, null)
    assert.ok(result.error)
  }
  assert.throws(() => saveTranscriptionDraft({ setItem: () => { throw new Error('quota') } }, { id: 'j' }, [], study), /保存失败/)
})
test('oversize draft leaves the previous saved result intact', () => {
  let writes = 0
  assert.throws(() => saveTranscriptionDraft({ setItem: () => writes++ }, { id: 'j' }, [{ text: '中'.repeat(800000) }], study), /容量/)
  assert.equal(writes, 0)
})
