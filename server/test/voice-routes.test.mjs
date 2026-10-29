import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerVoiceRoutes, previewContentDisposition } from '../src/app/voice-routes.mjs'
import { createPreviewCache } from '../src/voice/studio/preview-cache.mjs'

async function withServer(setup, run) {
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    req.identity = { ownerId: 'owner-a' }
    next()
  })
  setup(app)
  const server = createServer(app)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

function mockService(overrides = {}) {
  const profiles = [
    {
      id: 'p1',
      label: '刘震云·北大·降噪',
      provider: 'dashscope',
      remote_voice_id: 'voice-liu',
      target_model: 'qwen-audio-3.0-tts-flash',
      status: 'ready',
      favorite: true,
      tags: ['celebrity', 'denoise'],
    },
    {
      id: 'p2',
      label: 'fish-import',
      provider: 'fish',
      remote_voice_id: 'fish-1',
      status: 'ready',
      favorite: false,
      tags: ['import'],
    },
    {
      id: 'p3',
      label: '原野',
      provider: 'listenhub',
      remote_voice_id: 'CN-Man-Beijing-V2',
      target_model: 'flowtts',
      status: 'ready',
      favorite: false,
      tags: ['listenhub'],
    },
  ]
  return {
    list(_ownerId, { status } = {}) {
      const rows = profiles.filter(item => !status || item.status === status)
      return {
        status: 'ok',
        profiles: rows,
        tag_counts: { celebrity: 1, denoise: 1, import: 1 },
      }
    },
    patch(_ownerId, id, body) {
      const row = profiles.find(item => item.id === id)
      if (!row) {
        return {
          status: 'failed',
          error: true,
          error_code: 'profile_not_found',
          user_message: '未找到音色 profile。',
        }
      }
      if (Object.prototype.hasOwnProperty.call(body, 'favorite')) {
        row.favorite = Boolean(body.favorite)
      }
      if (Object.prototype.hasOwnProperty.call(body, 'tags')) {
        if (!Array.isArray(body.tags)) {
          return {
            status: 'failed',
            error: true,
            error_code: 'invalid_tags',
            user_message: '标签不合法。',
          }
        }
        row.tags = body.tags
      }
      if (Object.prototype.hasOwnProperty.call(body, 'label')) {
        row.label = String(body.label || '')
      }
      return { status: 'ok', profile: { ...row } }
    },
    capabilities() {
      return {
        status: 'ok',
        preview_text: '大家好，这是音色试听。今天天气不错，我们聊聊生活里的小事。',
        providers: [
          {
            id: 'dashscope',
            can_enroll: true,
            can_import_id: true,
            can_preview: true,
            needs_public_url: true,
            sample_hints: { min_sec: 3, max_sec: 30, formats: ['wav'] },
            quality_tips: ['录 5–15 秒连续自然说话'],
          },
          {
            id: 'fish',
            can_enroll: true,
            can_import_id: true,
            can_preview: false,
            preview_reason: 'preview_unsupported',
            needs_public_url: false,
            sample_hints: { min_sec: 5, max_sec: 20, formats: ['mp3'] },
            quality_tips: ['录 5–15 秒连续自然说话'],
          },
        ],
      }
    },
    status() {
      return {
        status: 'ok',
        active: { provider: 'dashscope', voice: 'voice-liu', model: 'qwen-audio-3.0-tts-flash' },
        confirmed: null,
      }
    },
    async confirm(_ownerId, input) {
      return {
        status: 'ok',
        switching: input.restart === true,
        profile: { id: input.profile_id, remote_voice_id: 'voice-liu' },
        provider: 'dashscope',
        remote_voice_id: 'voice-liu',
      }
    },
    ...overrides,
  }
}

test('GET /api/voice/profiles lists ready profiles and active voice', async () => {
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({
        provider: 'dashscope',
        apiKey: 'k',
        model: 'qwen-audio-3.0-tts-flash',
        sampleRate: 24000,
      }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/profiles`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.profiles.length, 3)
    assert.equal(body.active.voice, 'voice-liu')
  })
})

test('POST /api/voice/clone accepts a browser recording data URL', async () => {
  let received
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService({
        async clone(ownerId, input) {
          received = { ownerId, input }
          return { status: 'ok', profile: { id: 'recorded-1', label: input.label } }
        },
      }),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'dashscope',
        label: '我的声音',
        sample_data_url: 'data:audio/wav;base64,Uk lG'.replaceAll(' ', ''),
      }),
    })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).profile.id, 'recorded-1')
    assert.equal(received.ownerId, 'owner-a')
    assert.equal(received.input.sample_data_url, 'data:audio/wav;base64,Uk lG'.replaceAll(' ', ''))
  })
})

test('GET /api/voice/samples serves an opaque browser sample for provider fetches', async () => {
  const token = '11111111-1111-4111-8111-111111111111'
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      sampleAssetStore: {
        read(value) {
          return value === token
            ? { mime: 'audio/wav', bytes: Buffer.from('RIFFsample') }
            : null
        },
      },
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/samples/${token}`)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'audio/wav')
    assert.equal(Buffer.from(await res.arrayBuffer()).toString(), 'RIFFsample')
  })
})

test('preview Content-Disposition names the wav after the friendly voice', () => {
  assert.equal(
    previewContentDisposition({ label: '刘震云·北大·降噪' }, { download: true }),
    `attachment; filename="preview.wav"; filename*=UTF-8''${encodeURIComponent('刘震云.wav')}`,
  )
  assert.match(previewContentDisposition({ label: '雷军' }), /^inline;/)
})

test('POST /api/voice/preview warms cache; GET serves cached wav', async () => {
  const wav = Buffer.alloc(48)
  wav.write('RIFF', 0)
  const dir = mkdtempSync(join(tmpdir(), 'voice-routes-preview-'))
  const previewCache = createPreviewCache({ dir })
  let synthCalls = 0
  try {
    await withServer(app => {
      registerVoiceRoutes(app, {
        voiceStudioService: mockService(),
        previewCache,
        getCascadeTts: () => ({
          provider: 'dashscope',
          apiKey: 'k',
          model: 'qwen-audio-3.0-tts-flash',
          sampleRate: 24000,
        }),
        synthesizePreview: async ({ voice }) => {
          assert.equal(voice, 'voice-liu')
          synthCalls += 1
          return wav
        },
      })
    }, async base => {
      const missing = await fetch(`${base}/api/voice/profiles/p1/preview`)
      assert.equal(missing.status, 404)

      const warm = await fetch(`${base}/api/voice/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: 'p1' }),
      })
      assert.equal(warm.status, 200)
      assert.equal(synthCalls, 1)

      const cached = await fetch(`${base}/api/voice/profiles/p1/preview`)
      assert.equal(cached.status, 200)
      assert.match(cached.headers.get('content-type') || '', /audio\/wav/)
      assert.match(cached.headers.get('content-disposition') || '', /^inline;/)
      const buf = Buffer.from(await cached.arrayBuffer())
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF')

      const downloaded = await fetch(`${base}/api/voice/profiles/p1/preview?download=1`)
      assert.equal(downloaded.status, 200)
      const disposition = downloaded.headers.get('content-disposition') || ''
      assert.match(disposition, /^attachment;/)
      assert.match(disposition, /filename\*=UTF-8''/)
      assert.ok(disposition.includes(encodeURIComponent('刘震云.wav')))

      const again = await fetch(`${base}/api/voice/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: 'p1' }),
      })
      assert.equal(again.status, 200)
      assert.equal(synthCalls, 1, 'cache hit should not re-synthesize')

      const list = await fetch(`${base}/api/voice/profiles`)
      const body = await list.json()
      const p1 = body.profiles.find(item => item.id === 'p1')
      assert.equal(p1.has_preview, true)
    assert.equal(p1.preview_url, '/api/voice/profiles/p1/preview')
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('POST /api/voice/preview rejects non-studio providers and allows ListenHub', async () => {
  let previewed = null
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({
        apiKey: 'dash-key',
        model: 'm',
        sampleRate: 24000,
        listenhub: { apiKey: 'lh-key', model: 'flowtts', sampleRate: 24000, baseUrl: 'https://api.marswave.ai' },
      }),
      synthesizePreview: async input => {
        previewed = input
        return Buffer.from('RIFF')
      },
    })
  }, async base => {
    const rejected = await fetch(`${base}/api/voice/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile_id: 'p2' }),
    })
    assert.equal(rejected.status, 503)
    assert.equal((await rejected.json()).error_code, 'studio_fish_unconfigured')

    const allowed = await fetch(`${base}/api/voice/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile_id: 'p3' }),
    })
    assert.equal(allowed.status, 200)
    assert.equal(previewed.provider, 'listenhub')
    assert.equal(previewed.voice, 'CN-Man-Beijing-V2')
  })
})

test('POST /api/voice/confirm delegates to service', async () => {
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm' }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile_id: 'p1' }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.switching, false)
  })
})

test('POST /api/voice/profiles/:id/select exposes the platform selection name', async () => {
  let selected
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService({
        async confirm(_ownerId, input) {
          selected = input
          return { status: 'ok', switching: false, profile: { id: input.profile_id } }
        },
      }),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/profiles/p2/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restart: true }),
    })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).profile.id, 'p2')
    assert.deepEqual(selected, { restart: true, profile_id: 'p2' })
  })
})

test('routes return 503 when voice studio disabled', async () => {
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: null,
      getCascadeTts: () => ({}),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/profiles`)
    assert.equal(res.status, 503)
  })
})

test('GET /api/voice/profiles supports gallery filters and tag_counts', async () => {
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm' }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const fav = await fetch(`${base}/api/voice/profiles?favorite=1`)
    assert.equal(fav.status, 200)
    const favBody = await fav.json()
    assert.equal(favBody.profiles.length, 1)
    assert.equal(favBody.profiles[0].id, 'p1')
    assert.equal(favBody.tag_counts.denoise, 1)

    const tagged = await fetch(`${base}/api/voice/profiles?tag=import`)
    const taggedBody = await tagged.json()
    assert.equal(taggedBody.profiles.length, 1)
    assert.equal(taggedBody.profiles[0].id, 'p2')

    const q = await fetch(`${base}/api/voice/profiles?q=刘震云`)
    const qBody = await q.json()
    assert.equal(qBody.profiles.length, 1)
  })
})

test('PATCH /api/voice/profiles/:id updates favorite without restart', async () => {
  let restarted = 0
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService({
        patch(ownerId, id, body) {
          assert.equal(ownerId, 'owner-a')
          assert.equal(id, 'p1')
          assert.equal(body.favorite, true)
          return {
            status: 'ok',
            profile: {
              id: 'p1',
              favorite: true,
              tags: ['celebrity', 'denoise'],
              label: '刘震云·北大·降噪',
              provider: 'dashscope',
              remote_voice_id: 'voice-liu',
              status: 'ready',
            },
          }
        },
        confirm: async () => {
          restarted += 1
          return { status: 'ok' }
        },
      }),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm' }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/profiles/p1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ favorite: true }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.profile.favorite, true)
    assert.equal(restarted, 0)
  })
})

test('DELETE /api/voice/profiles/:id removes a local profile', async () => {
  let removed = null
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService({
        remove(ownerId, id) {
          assert.equal(ownerId, 'owner-a')
          assert.equal(id, 'p2')
          removed = id
          return { status: 'ok', profile: { id, label: 'fish-import' } }
        },
      }),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm' }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/profiles/p2`, { method: 'DELETE' })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.profile.id, 'p2')
    assert.equal(removed, 'p2')
  })
})

test('GET /api/voice/capabilities returns provider preview matrix', async () => {
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm' }),
      synthesizePreview: async () => Buffer.from('RIFF'),
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/capabilities`)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    const dash = body.providers.find(item => item.id === 'dashscope')
    assert.equal(dash.can_preview, true)
    assert.ok(Array.isArray(dash.quality_tips) && dash.quality_tips.length >= 1)
  })
})

test('POST /api/voice/narrate resolves author and returns json report', async () => {
  const wav = Buffer.alloc(48)
  wav.write('RIFF', 0)
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({
        provider: 'dashscope',
        apiKey: 'k',
        model: 'qwen-audio-3.0-tts-flash',
        sampleRate: 24000,
        voice: 'fallback-voice',
      }),
      synthesizePreview: async () => Buffer.from('RIFF'),
      synthesizeNarrationFn: async ({ voice, author, matchType }) => {
        assert.equal(voice, 'voice-liu')
        assert.equal(author, '刘震云')
        assert.equal(matchType, 'author')
        return {
          wav,
          sampleRate: 24000,
          segments: [],
          units: ['今天分享的是。'],
          report: {
            provider: 'qwaudio-dashscope',
            speaker: voice,
            alignment: { version: 2, segments: [] },
          },
        }
      },
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/narrate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        text: '今天分享的是。',
        author: '刘震云',
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.voice_match.friendly_name, '刘震云')
    assert.equal(body.voice_match.remote_voice_id, 'voice-liu')
    assert.equal(body.report.provider, 'qwaudio-dashscope')
    assert.ok(body.audio_base64)
  })
})

test('POST /api/voice/story resolves each profile and returns merged audio', async () => {
  const wav = Buffer.from('story-wav')
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm', sampleRate: 24000 }),
      synthesizeStoryFn: async ({ segments }) => {
        assert.deepEqual(segments.map(item => [item.speaker, item.voice]), [
          ['旁白', 'voice-liu'],
          ['角色 A', 'voice-liu'],
        ])
        return {
          wav,
          segments: [],
          report: { provider: 'qwaudio-story', speaker_count: 2 },
        }
      },
    })
  }, async base => {
    const res = await fetch(`${base}/api/voice/story`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        segments: [
          { speaker: '旁白', text: '故事开始。', profile_id: 'p1' },
          { speaker: '角色 A', text: '你好。', voice: 'voice-liu' },
        ],
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.status, 'ok')
    assert.equal(body.report.provider, 'qwaudio-story')
    assert.ok(body.audio_base64)
  })
})

test('POST /api/voice/podcast writes a script then synthesizes selected hosts', async () => {
  const wav = Buffer.from('podcast-wav')
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getCascadeTts: () => ({ apiKey: 'k', model: 'm', sampleRate: 24000 }),
      generatePodcastScriptFn: async ({ topic, speakers }) => {
        assert.equal(topic, '人工智能会不会取代编剧')
        assert.equal(speakers[0].profileId, 'p1')
        return {
          title: '编剧夜话',
          segments: [{ speaker: speakers[0].speaker, text: '我先开场。', profileId: speakers[0].profileId }],
        }
      },
      synthesizeStoryFn: async ({ segments }) => {
        assert.deepEqual(segments.map(item => [item.speaker, item.voice, item.text]), [
          ['刘震云', 'voice-liu', '我先开场。'],
        ])
        return { wav, segments: [], report: { provider: 'qwaudio-story', speaker_count: 1 } }
      },
    })
  }, async base => {
    const missing = await fetch(`${base}/api/voice/podcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ speakers: [{ profile_id: 'p1' }] }),
    })
    assert.equal(missing.status, 400)
    assert.equal((await missing.json()).error_code, 'podcast_topic_required')
    const debate = await fetch(`${base}/api/voice/podcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ topic: '远程办公', mode: 'debate', speakers: [{ profile_id: 'p1' }] }),
    })
    assert.equal(debate.status, 400)
    const res = await fetch(`${base}/api/voice/podcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        topic: '人工智能会不会取代编剧',
        requirements: '轻松一点',
        mode: 'quick',
        speakers: [{ speaker: '刘震云', profile_id: 'p1' }],
      }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.title, '编剧夜话')
    assert.deepEqual(body.segments, [{ speaker: '刘震云', text: '我先开场。', profile_id: 'p1' }])
    assert.ok(body.audio_base64)
  })
})

test('POST /api/voice/podcast uses ListenHub episode API for ListenHub hosts', async () => {
  const wav = Buffer.from('RIFF-listenhub')
  await withServer(app => {
    registerVoiceRoutes(app, {
      voiceStudioService: mockService(),
      getStudioTts: () => ({
        apiKey: '',
        listenhub: { apiKey: 'lh-secret', baseUrl: 'https://api.marswave.ai', model: 'flowtts', sampleRate: 24000 },
      }),
      generatePodcastScriptFn: async () => { throw new Error('should not write dashscope script') },
      generateListenHubPodcastFn: async input => {
        assert.equal(input.topic, '介绍人工智能')
        assert.equal(input.apiKey, 'lh-secret')
        assert.equal(input.speakers[0].voice, 'CN-Man-Beijing-V2')
        return {
          title: '智能简史',
          wav,
          segments: [{ speaker: '原野', text: '今天我们聊人工智能。', profile_id: 'p3' }],
          report: { provider: 'listenhub-podcast', episode_id: 'ep-1' },
        }
      },
    })
  }, async base => {
    const unsupported = await fetch(`${base}/api/voice/podcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ topic: '远程办公', speakers: [{ profile_id: 'p2' }] }),
    })
    assert.equal(unsupported.status, 503)
    assert.equal((await unsupported.json()).error_code, 'studio_fish_unconfigured')
    const res = await fetch(`${base}/api/voice/podcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ topic: '介绍人工智能', speakers: [{ profile_id: 'p3' }] }),
    })
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.title, '智能简史')
    assert.equal(body.report.provider, 'listenhub-podcast')
    assert.equal(body.audio_base64, wav.toString('base64'))
  })
})

test('studio synthesis isolates its credentials from conversation providers and missing keys fail before synthesis', async () => {
  let configured = true
  const calls = []
  await withServer(app => registerVoiceRoutes(app, {
    voiceStudioService: mockService(),
    getCascadeTts: () => ({ provider: 'fish', apiKey: 'other-service-secret', model: 'fish-model' }),
    getStudioTts: () => ({ apiKey: configured ? 'studio-secret' : '', model: 'studio-model' }),
    synthesizeNarrationFn: async input => { calls.push(input); return { wav: Buffer.from('wav'), report: {} } },
    synthesizeStoryFn: async input => { calls.push(input); return { wav: Buffer.from('wav'), report: {}, segments: [] } },
  }), async base => {
    for (const [path, body] of [['narrate', { text: '原创说明', profile_id: 'p1' }], ['story', { segments: [{ text: '原创台词', profile_id: 'p1' }] }]]) {
      const response = await fetch(`${base}/api/voice/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      assert.equal(response.status, 200)
    }
    assert.ok(calls.every(input => (
      input.apiKey === 'studio-secret'
      || input.segments?.every(segment => segment.apiKey === 'studio-secret')
    )))
    assert.ok(calls.every(input => input.apiKey !== 'other-service-secret'))
    configured = false
    const response = await fetch(`${base}/api/voice/narrate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '原创说明', profile_id: 'p1' }) })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).error_code, 'studio_tts_unconfigured')
    assert.equal(calls.length, 2)
  })
})
