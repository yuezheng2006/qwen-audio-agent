import test from 'node:test'
import assert from 'node:assert/strict'
import {
  generateListenHubPodcast,
  listenHubOpenApiUrl,
  listenHubPodcastQuery,
  normalizeListenHubScripts,
  unwrapListenHub,
} from '../src/voice/studio/listenhub-podcast.mjs'

test('ListenHub podcast helpers unwrap envelope and map scripts', () => {
  assert.equal(listenHubOpenApiUrl('https://api.marswave.ai/', 'podcast/episodes'), 'https://api.marswave.ai/openapi/v1/podcast/episodes')
  assert.equal(listenHubPodcastQuery({ topic: '书店', requirements: '轻松' }), '书店\n要求：轻松')
  assert.equal(unwrapListenHub({ code: 0, data: { episodeId: 'ep-1' } }).episodeId, 'ep-1')
  assert.throws(() => unwrapListenHub({ code: 29998, message: 'rate' }), /rate/)
  const segments = normalizeListenHubScripts(
    [{ speakerId: 'a', speakerName: '原野', content: '开场。' }, { speakerId: 'b', content: '接话。' }],
    [{ voice: 'a', speaker: '原野', profileId: 'p1' }, { voice: 'b', speaker: '晓曼', profileId: 'p2' }],
  )
  assert.deepEqual(segments, [
    { speaker: '原野', text: '开场。', profile_id: 'p1', speaker_id: 'a' },
    { speaker: '晓曼', text: '接话。', profile_id: 'p2', speaker_id: 'b' },
  ])
})

test('generateListenHubPodcast creates, polls and downloads WAV', async () => {
  const calls = []
  const wavHeader = Buffer.from('RIFF')
  const result = await generateListenHubPodcast({
    topic: '人工智能简史',
    speakers: [{ voice: 'CN-Man-Beijing-V2', speaker: '原野', profileId: 'host' }],
    apiKey: 'lh-key',
    initialWaitMs: 0,
    intervalMs: 0,
    decodeMp3: async () => Buffer.alloc(480),
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), method: options.method || 'GET', body: options.body })
      if (String(url).endsWith('/podcast/episodes') && options.method === 'POST') {
        return { ok: true, json: async () => ({ code: 0, data: { episodeId: 'ep-9' } }) }
      }
      if (String(url).includes('/podcast/episodes/ep-9')) {
        return {
          ok: true,
          json: async () => ({
            code: 0,
            data: {
              episodeId: 'ep-9',
              processStatus: 'success',
              title: '智能简史',
              credits: 3,
              audioUrl: 'https://assets.example/ep-9.mp3',
              scripts: [{ speakerId: 'CN-Man-Beijing-V2', speakerName: '原野', content: '今天我们聊人工智能。' }],
            },
          }),
        }
      }
      if (String(url).endsWith('.mp3')) {
        return { ok: true, arrayBuffer: async () => Buffer.from('mp3') }
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  assert.equal(result.title, '智能简史')
  assert.equal(result.wav.subarray(0, 4).toString(), wavHeader.toString())
  assert.equal(result.report.provider, 'listenhub-podcast')
  assert.equal(result.report.episode_id, 'ep-9')
  assert.equal(result.segments[0].text, '今天我们聊人工智能。')
  assert.equal(calls[0].method, 'POST')
  assert.match(calls[0].url, /\/podcast\/episodes$/)
})
