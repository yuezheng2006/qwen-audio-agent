import { resolveAuthorVoice, serializeVoiceMatch } from '../voice/studio/author-voice.mjs'
import { studioEngineFor } from '../voice/studio/tts-config.mjs'
import { composeTtsStyle } from '../../../shared/tts-style.mjs'
import { synthesizeNarration } from '../voice/studio/narrate.mjs'
import { buildVoiceCapabilityManifest } from '../../../shared/voice-capability-manifest.mjs'
import express from 'express'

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
  getLingStudioApiKey = () => process.env.LING_STUDIO_API_KEY || '',
  fetchImpl = globalThis.fetch,
} = {}) {
  app.post('/api/speech/idea-inbox', localOnly, express.raw({ type: ['audio/wav', 'audio/mpeg', 'audio/mp3'], limit: '24mb' }), route(async (req, res) => {
    const mime = String(req.headers['content-type'] || '').split(';')[0].toLowerCase()
    if (!['audio/wav', 'audio/mpeg', 'audio/mp3'].includes(mime) || !Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ error: '请上传 WAV 或 MP3 音频。', error_code: 'audio_required' })
    }
    const apiKey = String(getLingStudioApiKey() || '').trim()
    if (!apiKey) return res.status(503).json({ error: '请先在「设置 → 服务」配置 Ling Studio API Key。', error_code: 'ling_studio_unconfigured' })
    const base64 = req.body.toString('base64')
    const mimeType = mime === 'audio/mp3' ? 'audio/mpeg' : mime
    const response = await fetchImpl('https://api.ant-ling.com/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'Ming-3.0-audio-flash',
        stream: false,
        max_completion_tokens: 8192,
        messages: [
          { role: 'system', content: `你是口述需求整理助手。先尽量忠实转录音频，再根据说话者最后明确表达的决定整理需求。必须遵守改口、否定、暂缓和边界；不得把提问、假设、犹豫或后来撤回的内容写成本次待办。不要替用户决定未确定事项。仅输出 JSON 对象，字段为 transcript（完整转录，听不清处标记[听不清]，专有名词保持原样或注明待核对）、summary、in_scope（本次明确要做的事项数组）、deferred（暂缓/本次不做数组）、boundaries（明确禁止或不修改的边界数组）、future_ideas（未来想法数组）、open_questions（待确认事项数组）、evidence（关键判断数组，每项包含 quote、decision、reason）。每项尽量引用原话；没有内容时返回空数组。` },
          { role: 'user', content: [
            { type: 'audio_url', audio_url: { url: `data:${mimeType};base64,${base64}` } },
            { type: 'text', text: '请整理这段口述，并严格区分本次待办、暂缓事项、修改边界、未来灵感和待确认事项。' },
          ] },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = payload?.error?.message || payload?.message || `Ling Studio 请求失败（${response.status}）`
      return res.status(response.status === 429 ? 429 : 502).json({ error: String(message).slice(0, 500), error_code: 'ling_studio_request_failed' })
    }
    const content = payload?.choices?.[0]?.message?.content
    const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map(part => part?.text || '').join('') : ''
    if (!text.trim()) return res.status(502).json({ error: 'Ming 没有返回需求整理结果。', error_code: 'ling_studio_empty_response' })
    const jsonText = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    let result
    try { result = JSON.parse(jsonText) } catch { return res.status(502).json({ error: 'Ming 返回内容不是有效 JSON。', error_code: 'ling_studio_invalid_result', raw: text.slice(0, 20000) }) }
    return res.json({ status: 'ok', provider: 'ling-studio', model: 'Ming-3.0-audio-flash', result })
  }))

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
