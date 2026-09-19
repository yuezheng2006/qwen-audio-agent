import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assignPodcastSpeakers,
  extractJsonObject,
  generatePodcastScript,
  normalizePodcastMode,
  normalizePodcastSpeakers,
  podcastScriptPrompt,
} from '../src/voice/studio/podcast-script.mjs'

const hosts = [
  { speaker: '刘震云', profileId: 'liu' },
  { speaker: '罗永浩', profileId: 'luo' },
]

test('podcast script prompt names the selected hosts and mode', () => {
  const prompt = podcastScriptPrompt({
    topic: '人工智能会不会取代编剧',
    requirements: '轻松一点，面向外行人',
    mode: 'debate',
    speakers: hosts,
  })
  assert.equal(prompt.mode, 'debate')
  assert.match(prompt.user, /刘震云、罗永浩/)
  assert.match(prompt.user, /辩论/)
  assert.match(prompt.system, /JSON/)
})

test('podcast script parser maps host aliases and drops empty lines', () => {
  const parsed = extractJsonObject('好的\n```json\n{"title":"编剧夜话","segments":[{"speaker":"老刘","text":"先说一句。"},{"speaker":"罗永浩","text":"我反对。"},{"speaker":"旁白","text":""}]}\n```')
  assert.equal(parsed.title, '编剧夜话')
  const segments = assignPodcastSpeakers(parsed.segments, hosts)
  assert.deepEqual(segments.map(item => [item.speaker, item.profile_id, item.text]), [
    ['刘震云', 'liu', '先说一句。'],
    ['罗永浩', 'luo', '我反对。'],
  ])
})

test('generatePodcastScript uses the text seam and rejects debate with one host', async () => {
  assert.equal(normalizePodcastMode('DEEP'), 'deep')
  assert.deepEqual(normalizePodcastSpeakers([{ profile_id: 'liu', speaker: '刘震云' }, { profile_id: 'liu' }]), [
    { profileId: 'liu', speaker: '刘震云' },
  ])
  await assert.rejects(
    () => generatePodcastScript({ topic: '远程办公', mode: 'debate', speakers: [hosts[0]] }),
    /两位主持/,
  )
  const result = await generatePodcastScript({
    topic: '远程办公',
    mode: 'quick',
    speakers: hosts,
    callText: async ({ user }) => {
      assert.match(user, /远程办公/)
      return '{"title":"远程","segments":[{"speaker":"刘震云","text":"我先开场。"},{"speaker":"罗永浩","text":"我来接。"}]}'
    },
  })
  assert.equal(result.title, '远程')
  assert.equal(result.segments[1].profileId, 'luo')
})
