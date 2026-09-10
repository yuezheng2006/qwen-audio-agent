import test from 'node:test'
import assert from 'node:assert/strict'
import { parseStoryProject, serializeStoryProject } from '../src/story-project.js'

test('story project round trip preserves ordered incomplete drafts without leaking unrelated data', () => {
  const segments = [{ id: 'old', speaker: '旁白', text: '第一段', profileId: 'voice-a', secret: 'do-not-export' }, { speaker: '访客', text: '', profileId: '' }]
  const encoded = serializeStoryProject(segments)
  assert.equal(encoded.includes('do-not-export'), false)
  const result = parseStoryProject(encoded)
  assert.deepEqual(result.map(({ speaker, text, profileId }) => ({ speaker, text, profileId })), segments.map(({ speaker, text, profileId }) => ({ speaker, text, profileId })))
  assert.notEqual(result[0].id, 'old')
  assert.notEqual(result[0].id, result[1].id)
})

test('story project rejects unsupported or malformed imports before replacing an existing draft', () => {
  assert.throws(() => serializeStoryProject(Array.from({length:65}, () => ({speaker:'A',text:'hello',profileId:'voice'}))))
  for (const source of ['no-json', '{}', JSON.stringify({format:'lingora-story',version:2,segments:[]}),JSON.stringify({format:'lingora-story',version:1,segments:[{speaker:'A',text: {},profileId:'x'}]}), ' '.repeat(4*1024*1024+1)]) assert.throws(() => parseStoryProject(source))
})
