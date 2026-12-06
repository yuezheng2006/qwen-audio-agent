import { resolveAuthorVoice, serializeVoiceMatch } from '../voice/studio/author-voice.mjs'
import { studioEngineFor } from '../voice/studio/tts-config.mjs'
import { composeTtsStyle } from '../../../shared/tts-style.mjs'
import { synthesizeNarration } from '../voice/studio/narrate.mjs'
import { buildVoiceCapabilityManifest } from '../../../shared/voice-capability-manifest.mjs'

function localOnly(req, res, next) {
  if (req.identity?.access !== 'local') {
    return res.status(403).json({
      error: '本机语音能力只能从本机调用。',
      error_code: 'local_access_required',
    })
  }
  return next()
}

function listProfiles(service, ownerId) {
  return service?.list?.(ownerId)?.profiles || []
}

function route(handler) {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (error) {
      res.status(Number(error?.status) || 500).json({
        error: error?.message || '语音操作失败。',
        error_code: error?.code || 'speech_operation_failed',
        retryable: Boolean(error?.retryable),
      })
    }
  }
}

export function registerSpeechRoutes(app, {
  voiceStudioService,
  getSpeechConfig = () => ({}),
  getSpeechVerification = () => ({}),
  getSpeechManifest = null,
  recordSpeechVerification = () => false,
  platform = process.platform,
  getStudioTts = () => ({}),
  synthesizeNarrationFn = synthesizeNarration,
} = {}) {
  app.get('/api/speech/capabilities', route(async (req, res) => {
    const service = voiceStudioService?.capabilities?.() || {}
    res.json({
      protocol: 'qwen-audio-agent.speech.v1',
      data_policy: 'local_gateway',
      operations: {
        transcribe: Boolean(voiceStudioService?.transcribe),
        synthesize: Boolean(voiceStudioService),
        clone: Boolean(voiceStudioService?.clone),
      },
      foundations: getSpeechManifest?.() || buildVoiceCapabilityManifest({
        config: getSpeechConfig(),
        platform,
        verification: getSpeechVerification(),
      }),
      voice_studio: service,
      owner_id: req.identity?.ownerId || null,
    })
  }))

  app.post('/api/speech/transcribe', localOnly, route(async (req, res) => {
    const source = String(req.body?.source || '').trim()
    if (!source) return res.status(400).json({ error: '缺少音频 source。', error_code: 'source_required' })
    if (!voiceStudioService?.transcribe) {
      return res.status(503).json({ error: '语音转写暂不可用。', error_code: 'transcribe_unavailable' })
    }
    const result = await voiceStudioService.transcribe(req.identity?.ownerId, {
      source,
      language: req.body?.language,
      provider: req.body?.provider,
    })
    if (result?.status === 'ok' && String(result.text || '').trim()) {
      recordSpeechVerification('speech.asr', {
        evidence: 'speech-api:transcribe:completed',
      })
    }
    return res.status(result?.status === 'failed' ? 503 : 200).json(result)
  }))

  app.post('/api/speech/clone', localOnly, route(async (req, res) => {
    const sample = String(req.body?.sample_data_url || '').trim()
    if (!sample) return res.status(400).json({ error: '请提供 sample_data_url。', error_code: 'sample_missing' })
    if (sample.length > 7 * 1024 * 1024) return res.status(413).json({ error: '录音样本不能超过 5 MB。', error_code: 'sample_too_large' })
    const result = await voiceStudioService?.clone?.(req.identity?.ownerId, {
      provider: req.body?.provider,
      label: req.body?.label,
      target_model: req.body?.target_model,
      sample_data_url: sample,
      consent_data_url: req.body?.consent_data_url,
      consent_path: req.body?.consent_path,
    })
    if (!result) return res.status(503).json({ error: '声音克隆暂不可用。', error_code: 'clone_unavailable' })
    return res.status(result.status === 'ok' ? 200 : 400).json(result)
  }))

  app.post('/api/speech/synthesize', localOnly, route(async (req, res) => {
    const text = String(req.body?.text || '').trim()
    if (!text) return res.status(400).json({ error: '缺少 text。', error_code: 'text_required' })
    if (!voiceStudioService) return res.status(503).json({ error: '语音合成暂不可用。', error_code: 'synthesize_unavailable' })
    const profiles = listProfiles(voiceStudioService, req.identity?.ownerId)
    const match = resolveAuthorVoice({
      profiles,
      profileId: req.body?.profile_id,
      voice: req.body?.voice || req.body?.remote_voice_id,
      author: req.body?.author,
      fallbackVoice: getStudioTts()?.voice || '',
    })
    const remote = String(match.profile?.remoteId || match.profile?.remote_voice_id || '').trim()
    if (!match.profile || (!remote && match.profile.provider !== 'local-audiocpp')) {
      return res.status(404).json({ error: match.message || '无法解析音色。', error_code: 'voice_unresolved', voice_match: serializeVoiceMatch(match) })
    }
    const engine = studioEngineFor(match.profile, getStudioTts())
    if (engine.error) return res.status(engine.error.status).json({ error: engine.error.message, error_code: engine.error.code })
    const result = await synthesizeNarrationFn({
      text,
      apiKey: engine.apiKey,
      model: engine.model,
      voice: remote,
      sampleRate: engine.sampleRate || 24000,
      provider: engine.provider,
      dashscopeWsUrl: engine.dashscopeWsUrl,
      dashscopeWorkspaceId: engine.dashscopeWorkspaceId,
      dashscopeRegion: engine.dashscopeRegion,
      listenhubBaseUrl: engine.listenhubBaseUrl,
      fishBaseUrl: engine.fishBaseUrl,
      minimaxBaseUrl: engine.minimaxBaseUrl,
      minimaxGroupId: engine.minimaxGroupId,
      minimaxLanguageBoost: engine.minimaxLanguageBoost,
      localModelRuntime: engine.localModelRuntime,
      voiceLocator: engine.voiceLocator,
      label: match.profile.label || '',
      profileId: match.profile.id || null,
      instruction: composeTtsStyle({
        speed: req.body?.style?.speed || req.body?.speed,
        tone: req.body?.style?.tone || req.body?.tone,
        extra: req.body?.style?.extra || req.body?.instruction,
      }).instruction,
    })
    if (String(req.headers.accept || '').includes('application/json')) {
      return res.json({ status: 'ok', protocol: 'qwen-audio-agent.speech.v1', voice_match: serializeVoiceMatch(match), report: result.report, audio_base64: result.wav.toString('base64') })
    }
    res.setHeader('Content-Type', 'audio/wav')
    res.setHeader('Cache-Control', 'no-store')
    return res.send(result.wav)
  }))
}
