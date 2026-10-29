import { synthesizeVoicePreview } from '../voice/studio/preview.mjs'
import {
  createPreviewCache,
  withPreviewFlag,
} from '../voice/studio/preview-cache.mjs'
import { friendlyNarrateError, synthesizeNarration } from '../voice/studio/narrate.mjs'
import { synthesizeStory } from '../voice/studio/story.mjs'
import { generatePodcastScript } from '../voice/studio/podcast-script.mjs'
import { generateListenHubPodcast } from '../voice/studio/listenhub-podcast.mjs'
import { studioEngineFor } from '../voice/studio/tts-config.mjs'
import {
  friendlyVoiceName,
  resolveAuthorVoice,
  serializeVoiceMatch,
} from '../voice/studio/author-voice.mjs'
import {
  computeTagCounts,
  filterGalleryProfiles,
  normalizeFavorite,
} from '../voice/studio/profile-store.mjs'
import { composeTtsStyle } from '../../../shared/tts-style.mjs'
import { isStudioSynthesisProvider } from '../../../shared/studio-synthesis.mjs'

let previewTail = Promise.resolve()

function unavailable(res) {
  return res.status(503).json({
    error: 'Voice Studio 未启用',
    error_code: 'voice_studio_disabled',
  })
}

function parseTruthyQuery(value) {
  if (value === undefined || value === null || value === '') return undefined
  return normalizeFavorite(value) ? true : false
}

export function previewContentDisposition(profile, { download = false } = {}) {
  const name = friendlyVoiceName(profile).replace(/[\r\n"]/g, '').trim() || 'voice'
  const encoded = encodeURIComponent(`${name}.wav`)
  const kind = download ? 'attachment' : 'inline'
  return `${kind}; filename="preview.wav"; filename*=UTF-8''${encoded}`
}

export function listOwnerProfiles(service, ownerId, { status } = {}) {
  const primary = service.list(ownerId, status ? { status } : {})?.profiles || []
  // Smoke imports historically used owner "local"; personal HTTP identity is
  // user_personal — merge so GUI/tools see the same ready voices.
  if (String(ownerId) === 'user_personal') {
    const legacy = service.list('local', status ? { status } : {})?.profiles || []
    const byId = new Map(primary.map(item => [item.id, item]))
    for (const item of legacy) {
      if (!byId.has(item.id)) byId.set(item.id, item)
    }
    return [...byId.values()]
  }
  return primary
}

function findProfile(service, ownerId, profileId) {
  return listOwnerProfiles(service, ownerId).find(item => item.id === profileId) || null
}

async function withPreviewLock(fn) {
  const previous = previewTail
  let release
  previewTail = new Promise(resolve => {
    release = resolve
  })
  await previous.catch(() => {})
  try {
    return await fn()
  } finally {
    release()
  }
}

function engineError(res, engine) {
  return res.status(engine.error.status).json({
    error: engine.error.message,
    error_code: engine.error.code,
  })
}

export function registerVoiceRoutes(app, {
  voiceStudioService,
  getCascadeTts = () => ({}),
  getStudioTts = getCascadeTts,
  synthesizePreview = synthesizeVoicePreview,
  synthesizeNarrationFn = synthesizeNarration,
  synthesizeStoryFn = synthesizeStory,
  generatePodcastScriptFn = generatePodcastScript,
  generateListenHubPodcastFn = generateListenHubPodcast,
  getStudioLlm = () => ({}),
  previewCache = null,
  voiceProfileDir = '',
  sampleAssetStore = null,
} = {}) {
  const cache = previewCache || (
    voiceProfileDir ? createPreviewCache({ dir: voiceProfileDir }) : null
  )

  // DashScope's legacy voice-enrollment API fetches the sample itself. This
  // deliberately uses an opaque, single-purpose token rather than exposing
  // the profile directory or requiring browser cookies on the provider call.
  app.get('/api/voice/samples/:token', (req, res) => {
    const asset = sampleAssetStore?.read?.(req.params.token)
    if (!asset) return res.status(404).end()
    res.setHeader('Content-Type', asset.mime)
    res.setHeader('Content-Length', String(asset.bytes.length))
    res.setHeader('Cache-Control', 'public, max-age=300, immutable')
    return res.send(asset.bytes)
  })

  app.get('/api/voice/profiles', (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      const ownerId = req.identity?.ownerId
      const status = req.query.status ? String(req.query.status) : undefined
      const favorite = parseTruthyQuery(req.query.favorite)
      const tag = req.query.tag ? String(req.query.tag) : undefined
      const q = req.query.q ? String(req.query.q) : undefined
      const base = listOwnerProfiles(
        voiceStudioService,
        ownerId,
        status ? { status } : {},
      )
      const tag_counts = computeTagCounts(base)
      const profiles = filterGalleryProfiles(base, {
        ...(favorite ? { favorite: true } : {}),
        tag,
        q,
      }).map(profile => withPreviewFlag(profile, cache))
      const studioStatus = voiceStudioService.status(ownerId)
      res.json({
        status: 'ok',
        profiles,
        active: studioStatus.active || null,
        tag_counts,
      })
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })

  // Cached preview only — UI must not synthesize on click.
  app.get('/api/voice/profiles/:id/preview', (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    if (!cache) {
      return res.status(503).json({
        error: '试听缓存未配置',
        error_code: 'preview_cache_unavailable',
      })
    }
    const ownerId = req.identity?.ownerId
    const profileId = String(req.params.id || '').trim()
    const profile = findProfile(voiceStudioService, ownerId, profileId)
    if (!profile) {
      return res.status(404).json({
        error: '未找到音色 profile',
        error_code: 'profile_not_found',
      })
    }
    const wav = cache.read(profileId)
    if (!wav) {
      return res.status(404).json({
        error: '试听尚未准备，请先预热缓存',
        error_code: 'preview_not_ready',
      })
    }
    res.setHeader('Content-Type', 'audio/wav')
    res.setHeader('Cache-Control', 'private, max-age=86400')
    res.setHeader(
      'Content-Disposition',
      previewContentDisposition(profile, {
        download: parseTruthyQuery(req.query.download) === true,
      }),
    )
    res.send(wav)
  })

  app.patch('/api/voice/profiles/:id', (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      const ownerId = req.identity?.ownerId
      const profileId = String(req.params.id || '').trim()
      const body = req.body || {}
      let result = voiceStudioService.patch(ownerId, profileId, body)
      if (
        result.error_code === 'profile_not_found'
        && String(ownerId) === 'user_personal'
      ) {
        result = voiceStudioService.patch('local', profileId, body)
      }
      if (result.status !== 'ok') {
        const status = result.error_code === 'profile_not_found'
          ? 404
          : result.error_code === 'invalid_tags' || result.error_code === 'invalid_patch'
            ? 400
            : 400
        return res.status(status).json({
          error: result.user_message || '更新失败',
          error_code: result.error_code,
        })
      }
      res.json(result)
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })

  app.delete('/api/voice/profiles/:id', (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      const ownerId = req.identity?.ownerId
      const profileId = String(req.params.id || '').trim()
      let result = voiceStudioService.remove(ownerId, profileId)
      if (
        result.error_code === 'profile_not_found'
        && String(ownerId) === 'user_personal'
      ) {
        result = voiceStudioService.remove('local', profileId)
      }
      if (result.status !== 'ok') {
        return res.status(result.error_code === 'profile_not_found' ? 404 : 400).json({
          error: result.user_message || '删除失败',
          error_code: result.error_code,
        })
      }
      res.json(result)
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })

  app.get('/api/voice/capabilities', (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      if (typeof voiceStudioService.capabilities !== 'function') {
        return res.status(500).json({
          error: 'capabilities 未实现',
          error_code: 'capabilities_unavailable',
        })
      }
      res.json(voiceStudioService.capabilities())
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })

  app.post('/api/voice/design', async (req, res) => {
    if (!voiceStudioService?.design) return unavailable(res)
    try {
      const result = await voiceStudioService.design(req.identity?.ownerId, req.body || {})
      return res.status(result.status === 'ok' ? 200 : 400).json(result.status === 'ok' ? result : { ...result, error: result.user_message })
    } catch { return res.status(500).json({ error: '声音设计失败。' }) }
  })

  app.post('/api/voice/design/candidates/:candidateId/save', async (req, res) => {
    if (!voiceStudioService?.saveDesignCandidate) return unavailable(res)
    try {
      const result = await voiceStudioService.saveDesignCandidate(req.identity?.ownerId, req.params.candidateId)
      return res.status(result.status === 'ok' ? 200 : 400).json(result.status === 'ok' ? result : { ...result, error: result.user_message })
    } catch { return res.status(500).json({ error: '保存候选音色失败。' }) }
  })

  app.post('/api/voice/local-profile', (req, res) => {
    if (!voiceStudioService?.registerLocal) return unavailable(res)
    if (req.identity?.access !== 'local') {
      return res.status(403).json({
        error: '本地音色只能从本机创建。',
        error_code: 'local_access_required',
      })
    }
    const result = voiceStudioService.registerLocal(req.identity?.ownerId, req.body || {})
    return res.status(result.status === 'ok' ? 201 : 400).json(
      result.status === 'ok' ? result : { ...result, error: result.user_message },
    )
  })

  app.post('/api/voice/design/:profileId/status', async (req, res) => {
    if (!voiceStudioService?.refreshDesign) return unavailable(res)
    try {
      const result = await voiceStudioService.refreshDesign(req.identity?.ownerId, req.params.profileId)
      return res.status(result.status === 'ok' ? 200 : 400).json(result.status === 'ok' ? result : { ...result, error: result.user_message })
    } catch { return res.status(500).json({ error: '音色状态检查失败。' }) }
  })

  app.post('/api/voice/clone', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    const sample = String(req.body?.sample_data_url || '').trim()
    if (!sample) {
      return res.status(400).json({
        error: '请先录音。',
        error_code: 'sample_missing',
      })
    }
    if (sample.length > 7 * 1024 * 1024) {
      return res.status(413).json({
        error: '录音样本不能超过 5 MB。',
        error_code: 'sample_too_large',
      })
    }
    try {
      const result = await voiceStudioService.clone(req.identity?.ownerId, {
        provider: req.body?.provider,
        label: req.body?.label,
        target_model: req.body?.target_model,
        sample_data_url: sample,
        consent_data_url: req.body?.consent_data_url,
        consent_path: req.body?.consent_path,
      })
      if (result.status !== 'ok') {
        return res.status(result.error_code === 'provider_unconfigured' ? 409 : 400).json({
          error: result.user_message || '音色克隆失败。',
          error_code: result.error_code,
          retryable: result.retryable,
        })
      }
      return res.json(result)
    } catch (error) {
      return res.status(500).json({ error: error.message || '音色克隆失败。' })
    }
  })

  app.post('/api/voice/import', async (req, res) => {
    if (!voiceStudioService?.importVoice) return unavailable(res)
    try {
      const result = await voiceStudioService.importVoice(req.identity?.ownerId, {
        provider: req.body?.provider,
        remote_voice_id: req.body?.remote_voice_id,
        label: req.body?.label,
        target_model: req.body?.target_model,
      })
      if (result.status !== 'ok') {
        return res.status(400).json({
          error: result.user_message || '导入音色失败。',
          error_code: result.error_code,
        })
      }
      return res.json(result)
    } catch (error) {
      return res.status(500).json({ error: error.message || '导入音色失败。' })
    }
  })

  // Warm / rebuild preview cache (write-through). Gallery playback uses GET.
  app.post('/api/voice/preview', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    const ownerId = req.identity?.ownerId
    const profileId = String(req.body?.profile_id || '').trim()
    const force = Boolean(req.body?.force)
    if (!profileId) {
      return res.status(400).json({
        error: '缺少 profile_id',
        error_code: 'profile_required',
      })
    }
    const profile = findProfile(voiceStudioService, ownerId, profileId)
    if (!profile) {
      return res.status(404).json({
        error: '未找到音色 profile',
        error_code: 'profile_not_found',
      })
    }
    if (profile.source === 'design' && !['ready', 'confirmed'].includes(profile.status)) {
      return res.status(409).json({ error: '设计音色尚未通过审核，请先检查音色状态。', error_code: 'voice_not_ready' })
    }
    if (!isStudioSynthesisProvider(profile.provider)) {
      return res.status(400).json({
        error: '当前音色不支持试听',
        error_code: 'preview_unsupported',
      })
    }
    const remote = String(profile.remote_voice_id || '').trim()
    if (!remote && profile.provider !== 'local-audiocpp') {
      return res.status(400).json({
        error: '音色缺少 remote_voice_id',
        error_code: 'remote_voice_required',
      })
    }
    try {
      const wav = await withPreviewLock(async () => {
        if (!force && cache?.has(profileId)) {
          return cache.read(profileId)
        }
        const tts = getStudioTts() || {}
        const engine = studioEngineFor(profile, tts)
        if (engine.error) throw Object.assign(new Error(engine.error.message), { status: engine.error.status, code: engine.error.code })
        const synthesized = await synthesizePreview({
          apiKey: engine.apiKey,
          model: engine.model,
          voice: remote,
          sampleRate: engine.sampleRate || 24000,
          provider: engine.provider,
          dashscopeWsUrl: engine.dashscopeWsUrl,
          listenhubBaseUrl: engine.listenhubBaseUrl,
          fishBaseUrl: engine.fishBaseUrl,
          minimaxBaseUrl: engine.minimaxBaseUrl,
          minimaxGroupId: engine.minimaxGroupId,
          minimaxLanguageBoost: engine.minimaxLanguageBoost,
          localModelRuntime: engine.localModelRuntime,
          voiceLocator: engine.voiceLocator,
        })
        cache?.write(profileId, synthesized)
        return synthesized
      })
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Cache-Control', 'private, max-age=86400')
      res.send(wav)
    } catch (error) {
      res.status(error.status || 500).json({
        error: error.message || '试听失败',
        error_code: error.code || 'preview_failed',
      })
    }
  })

  app.post('/api/voice/narrate', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    const ownerId = req.identity?.ownerId
    const text = String(req.body?.text || '').trim()
    if (!text) {
      return res.status(400).json({
        error: '缺少 text',
        error_code: 'text_required',
      })
    }
    const profiles = listOwnerProfiles(voiceStudioService, ownerId)
    const tts = getStudioTts() || {}
    const match = resolveAuthorVoice({
      author: req.body?.author,
      profiles,
      profileId: req.body?.profile_id,
      voice: req.body?.voice || req.body?.remote_voice_id,
      fallbackVoice: tts.voice || '',
      allowDraftCelebs: Boolean(req.body?.allow_draft_celebs),
    })
    const remote = String(
      match.profile?.remoteId || match.profile?.remote_voice_id || '',
    ).trim()
    if (!match.profile || (!remote && match.profile.provider !== 'local-audiocpp')) {
      return res.status(404).json({
        error: match.message || '无法解析配音音色',
        error_code: 'voice_unresolved',
        voice_match: serializeVoiceMatch(match),
      })
    }
    const engine = studioEngineFor(match.profile, tts)
    if (engine.error) return engineError(res, engine)
    try {
      const style = composeTtsStyle({
        speed: req.body?.style?.speed || req.body?.speed,
        tone: req.body?.style?.tone || req.body?.tone,
        extra: req.body?.style?.extra || req.body?.instruction,
      })
      const result = await withPreviewLock(async () => synthesizeNarrationFn({
        text,
        apiKey: engine.apiKey,
        model: engine.model,
        voice: remote,
        sampleRate: engine.sampleRate || 24000,
        provider: engine.provider,
        dashscopeWsUrl: engine.dashscopeWsUrl,
        listenhubBaseUrl: engine.listenhubBaseUrl,
        fishBaseUrl: engine.fishBaseUrl,
        minimaxBaseUrl: engine.minimaxBaseUrl,
        minimaxGroupId: engine.minimaxGroupId,
        minimaxLanguageBoost: engine.minimaxLanguageBoost,
        localModelRuntime: engine.localModelRuntime,
        voiceLocator: engine.voiceLocator,
        joinPauseMs: req.body?.join_pause_ms,
        label: match.profile.label || '',
        profileId: match.profile.id || null,
        author: String(req.body?.author || ''),
        matchType: match.match_type,
        fallback: match.fallback,
        instruction: style.instruction,
      }))
      const accept = String(req.headers.accept || '')
      if (accept.includes('application/json')) {
        return res.json({
          status: 'ok',
          voice_match: serializeVoiceMatch(match),
          report: result.report,
          audio_base64: result.wav.toString('base64'),
        })
      }
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Voice-Match', encodeURIComponent(JSON.stringify(serializeVoiceMatch(match))))
      res.send(result.wav)
    } catch (error) {
      res.status(500).json({
        error: friendlyNarrateError(error),
        error_code: error.code || 'narrate_failed',
      })
    }
  })

  app.post('/api/voice/story', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    const ownerId = req.identity?.ownerId
    const inputSegments = Array.isArray(req.body?.segments) ? req.body.segments : []
    if (!inputSegments.length || inputSegments.length > 64) {
      return res.status(400).json({
        error: '故事至少需要一个、最多 64 个段落',
        error_code: 'story_segments_invalid',
      })
    }
    const profiles = listOwnerProfiles(voiceStudioService, ownerId)
    const tts = getStudioTts() || {}
    const segments = []
    for (const [index, input] of inputSegments.entries()) {
      const text = String(input?.text || '').trim()
      if (!text) {
        return res.status(400).json({
          error: `第 ${index + 1} 个段落缺少文本`,
          error_code: 'story_text_missing',
        })
      }
      const match = resolveAuthorVoice({
        profiles,
        profileId: input?.profile_id,
        voice: input?.voice,
      })
      const profile = match.profile
      const remote = String(profile?.remoteId || profile?.remote_voice_id || '').trim()
      if (!profile || (!remote && profile.provider !== 'local-audiocpp')) {
        return res.status(404).json({
          error: `第 ${index + 1} 个段落未选择有效音色`,
          error_code: 'story_voice_unresolved',
        })
      }
      const engine = studioEngineFor(profile, tts)
      if (engine.error) {
        return res.status(engine.error.status).json({
          error: `第 ${index + 1} 个段落：${engine.error.message}`,
          error_code: engine.error.code === 'studio_provider_unsupported' ? 'story_provider_unsupported' : engine.error.code,
        })
      }
      segments.push({
        text,
        voice: remote,
        speaker: String(input?.speaker || input?.label || `角色 ${index + 1}`).trim(),
        label: profile.label || '',
        profileId: profile.id || null,
        model: engine.model,
        provider: engine.provider,
        apiKey: engine.apiKey,
        sampleRate: engine.sampleRate || 24000,
        dashscopeWsUrl: engine.dashscopeWsUrl,
        listenhubBaseUrl: engine.listenhubBaseUrl,
        fishBaseUrl: engine.fishBaseUrl,
        minimaxBaseUrl: engine.minimaxBaseUrl,
        minimaxGroupId: engine.minimaxGroupId,
        minimaxLanguageBoost: engine.minimaxLanguageBoost,
        localModelRuntime: engine.localModelRuntime,
        voiceLocator: engine.voiceLocator,
      })
    }
    try {
      const result = await withPreviewLock(async () => synthesizeStoryFn({
        segments,
        joinPauseMs: req.body?.join_pause_ms,
        synthesizeNarration: synthesizeNarrationFn,
      }))
      const accept = String(req.headers.accept || '')
      if (accept.includes('application/json')) {
        return res.json({
          status: 'ok',
          report: result.report,
          segments: result.segments,
          audio_base64: result.wav.toString('base64'),
        })
      }
      res.setHeader('Content-Type', 'audio/wav')
      res.setHeader('Cache-Control', 'no-store')
      return res.send(result.wav)
    } catch (error) {
      return res.status(500).json({
        error: friendlyNarrateError(error) || '故事合成失败',
        error_code: error.code || 'story_failed',
      })
    }
  })

  app.post('/api/voice/podcast', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    const ownerId = req.identity?.ownerId
    const topic = String(req.body?.topic || '').trim()
    const requirements = String(req.body?.requirements || '').trim()
    const mode = String(req.body?.mode || 'quick').trim().toLowerCase()
    if (!['quick', 'deep', 'debate'].includes(mode)) {
      return res.status(400).json({ error: '模式须为快谈、深谈或辩论', error_code: 'podcast_mode_invalid' })
    }
    if (!topic) {
      return res.status(400).json({ error: '请先填写话题', error_code: 'podcast_topic_required' })
    }
    const inputSpeakers = Array.isArray(req.body?.speakers) ? req.body.speakers : []
    if (!inputSpeakers.length || inputSpeakers.length > 2) {
      return res.status(400).json({ error: '请选择 1 到 2 位主持', error_code: 'podcast_speakers_required' })
    }
    if (mode === 'debate' && inputSpeakers.length !== 2) {
      return res.status(400).json({ error: '辩论模式需要两位主持', error_code: 'podcast_speakers_required' })
    }
    const profiles = listOwnerProfiles(voiceStudioService, ownerId)
    const tts = getStudioTts() || {}
    const speakers = []
    for (const [index, input] of inputSpeakers.entries()) {
      const match = resolveAuthorVoice({
        profiles,
        profileId: input?.profile_id || input?.profileId,
        voice: input?.voice,
      })
      const profile = match.profile
      const remote = String(profile?.remoteId || profile?.remote_voice_id || '').trim()
      if (!profile || (!remote && profile.provider !== 'local-audiocpp')) {
        return res.status(404).json({
          error: `第 ${index + 1} 位主持未选择有效音色`,
          error_code: 'podcast_voice_unresolved',
        })
      }
      const engine = studioEngineFor(profile, tts)
      if (engine.error) {
        return res.status(engine.error.status).json({
          error: `第 ${index + 1} 位主持：${engine.error.message}`,
          error_code: engine.error.code === 'studio_provider_unsupported' ? 'podcast_provider_unsupported' : engine.error.code,
        })
      }
      speakers.push({
        speaker: String(input?.speaker || '').trim() || friendlyVoiceName(profile),
        profileId: profile.id,
        profile_id: profile.id,
        voice: remote,
        label: profile.label || '',
        model: engine.model,
        provider: engine.provider,
        apiKey: engine.apiKey,
        sampleRate: engine.sampleRate || 24000,
        dashscopeWsUrl: engine.dashscopeWsUrl,
        listenhubBaseUrl: engine.listenhubBaseUrl,
        fishBaseUrl: engine.fishBaseUrl,
        minimaxBaseUrl: engine.minimaxBaseUrl,
        minimaxGroupId: engine.minimaxGroupId,
        minimaxLanguageBoost: engine.minimaxLanguageBoost,
        localModelRuntime: engine.localModelRuntime,
        voiceLocator: engine.voiceLocator,
      })
    }
    const providers = [...new Set(speakers.map(item => item.provider))]
    if (providers.length > 1) {
      return res.status(400).json({ error: '同一期节目请使用同一家语音服务的主持', error_code: 'podcast_provider_mixed' })
    }
    try {
      if (providers[0] === 'listenhub') {
        const result = await withPreviewLock(async () => generateListenHubPodcastFn({
          topic,
          requirements,
          mode,
          speakers,
          apiKey: speakers[0].apiKey,
          baseUrl: speakers[0].listenhubBaseUrl,
          sampleRate: speakers[0].sampleRate || 24000,
        }))
        return res.json({
          status: 'ok',
          title: result.title || topic,
          report: result.report,
          segments: result.segments,
          audio_base64: result.wav.toString('base64'),
        })
      }
      if (providers[0] === 'dashscope' && !speakers[0].apiKey) {
        return res.status(503).json({ error: '请先配置通义语音密钥', error_code: 'studio_tts_unconfigured' })
      }
      const script = await generatePodcastScriptFn({
        topic,
        requirements,
        mode,
        speakers,
        llm: getStudioLlm() || {},
      })
      const segments = (script?.segments || []).map(item => {
        const host = speakers.find(entry => entry.profileId === item.profileId) || speakers[0]
        return {
          text: item.text,
          voice: host.voice,
          speaker: item.speaker || host.speaker,
          label: host.label,
          profileId: host.profileId,
          model: host.model,
          provider: host.provider,
          apiKey: host.apiKey,
          sampleRate: host.sampleRate,
          dashscopeWsUrl: host.dashscopeWsUrl,
          listenhubBaseUrl: host.listenhubBaseUrl,
          fishBaseUrl: host.fishBaseUrl,
          minimaxBaseUrl: host.minimaxBaseUrl,
          minimaxGroupId: host.minimaxGroupId,
          minimaxLanguageBoost: host.minimaxLanguageBoost,
          localModelRuntime: host.localModelRuntime,
          voiceLocator: host.voiceLocator,
        }
      })
      if (!segments.length) {
        return res.status(502).json({ error: '没有生成可用对白，请换个话题重试。', error_code: 'podcast_script_empty' })
      }
      const result = await withPreviewLock(async () => synthesizeStoryFn({
        segments,
        apiKey: tts.apiKey,
        model: tts.model,
        sampleRate: tts.sampleRate || 24000,
        joinPauseMs: req.body?.join_pause_ms,
        dashscopeWsUrl: tts.dashscopeWsUrl,
        synthesizeNarration: synthesizeNarrationFn,
      }))
      return res.json({
        status: 'ok',
        title: script.title || topic,
        report: result.report,
        segments: segments.map(item => ({
          speaker: item.speaker,
          text: item.text,
          profile_id: item.profileId,
        })),
        audio_base64: result.wav.toString('base64'),
      })
    } catch (error) {
      return res.status(error.status || 500).json({
        error: error.message || '播客生成失败',
        error_code: error.code || 'podcast_failed',
      })
    }
  })

  app.post('/api/voice/confirm', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      const ownerId = req.identity?.ownerId
      const profileId = String(req.body?.profile_id || '').trim()
      let result = await voiceStudioService.confirm(ownerId, {
        profile_id: profileId || undefined,
        provider: req.body?.provider,
        remote_voice_id: req.body?.remote_voice_id,
        restart: req.body?.restart,
      })
      // Profile may live under legacy owner "local" — import then confirm.
      if (
        result.error_code === 'profile_not_found'
        && profileId
        && String(ownerId) === 'user_personal'
      ) {
        const legacy = findProfile(voiceStudioService, ownerId, profileId)
        if (legacy?.remote_voice_id && legacy?.provider) {
          const imported = await voiceStudioService.importVoice(ownerId, {
            provider: legacy.provider,
            remote_voice_id: legacy.remote_voice_id,
            label: legacy.label,
            target_model: legacy.target_model,
          })
          if (imported.status === 'ok' && imported.profile?.id) {
            result = await voiceStudioService.confirm(ownerId, {
              profile_id: imported.profile.id,
              restart: req.body?.restart,
            })
          }
        }
      }
      if (result.status !== 'ok') {
        const status = result.error_code === 'mode_conflict' ? 409 : 400
        return res.status(status).json({
          error: result.user_message || '确认失败',
          error_code: result.error_code,
        })
      }
      res.json(result)
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })

  // Platform naming: selecting a ready profile is the public operation;
  // /confirm remains as the backwards-compatible alias used by older UI.
  app.post('/api/voice/profiles/:id/select', async (req, res) => {
    if (!voiceStudioService) return unavailable(res)
    try {
      const result = await voiceStudioService.confirm(req.identity?.ownerId, {
        ...(req.body || {}),
        profile_id: String(req.params.id || '').trim(),
      })
      if (result.status !== 'ok') {
        const status = result.error_code === 'mode_conflict' ? 409 : 400
        return res.status(status).json({
          error: result.user_message || '选择音色失败',
          error_code: result.error_code,
        })
      }
      res.json(result)
    } catch (error) {
      res.status(500).json({ error: error.message })
    }
  })
}
