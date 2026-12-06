/** Studio narration uses DashScope or ListenHub, independently of conversation cascade. */

import { isStudioSynthesisProvider } from '../../../../shared/studio-synthesis.mjs'

const LISTENHUB_BASE = 'https://api.marswave.ai'

export function studioTtsConfig(config = {}) {
  const current = config.cascade?.tts || {}
  const dashscope = current.provider === 'dashscope' ? current : {}
  const listenhub = current.provider === 'listenhub' ? current : {}
  const gemini = current.provider === 'gemini' ? current : {}
  return {
    provider: 'dashscope',
    apiKey: dashscope.apiKey || config.dashscopeApiKey || '',
    dashscopeWorkspaceId: config.dashscopeWorkspaceId || '',
    dashscopeRegion: config.dashscopeRegion || 'cn-beijing',
    model: dashscope.model || 'qwen-audio-3.0-tts-flash',
    voice: dashscope.voice || '',
    sampleRate: dashscope.sampleRate || 24000,
    dashscopeWsUrl: dashscope.dashscopeWsUrl,
    localModelRuntime: config.cascade?.localModelRuntime,
    listenhub: {
      apiKey: listenhub.apiKey || config.listenhubApiKey || '',
      model: listenhub.model || 'flowtts',
      voice: listenhub.voice || '',
      sampleRate: listenhub.sampleRate || 24000,
      baseUrl: listenhub.listenhubBaseUrl || config.listenhubBaseUrl || LISTENHUB_BASE,
    },
    gemini: {
      apiKey: gemini.apiKey || config.googleApiKey || process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || '',
      model: gemini.model || 'gemini-3.8-flash-tts',
      voice: gemini.voice || '',
      sampleRate: gemini.sampleRate || 24000,
      geminiBaseUrl: gemini.geminiBaseUrl,
    },
    fish: {
      apiKey: String(config.fishApiKey || '').trim(),
      baseUrl: String(config.fishBaseUrl || '').trim(),
    },
    minimax: {
      apiKey: String(config.minimaxApiKey || '').trim(),
      baseUrl: String(config.minimaxBaseUrl || 'https://api.minimaxi.com').replace(/\/+$/, ''),
      groupId: String(config.minimaxGroupId || '').trim(),
      languageBoost: String(config.minimaxLanguageBoost || 'Chinese').trim() || 'Chinese',
    },
  }
}

function remoteVoice(profile) {
  return String(profile?.remote_voice_id || profile?.remoteId || '').trim()
}

export function studioEngineFor(profile, tts = {}) {
  const provider = String(profile?.provider || 'dashscope').trim() || 'dashscope'
  if (!isStudioSynthesisProvider(provider)) {
    return {
      error: {
        status: 400,
        code: 'studio_provider_unsupported',
        message: '当前音色暂不支持工作室合成',
      },
    }
  }
  if (provider === 'local-audiocpp') {
    if (!tts.localModelRuntime?.synthesize) {
      return {
        error: {
          status: 503,
          code: 'studio_local_runtime_unavailable',
          message: '本地语音模型运行时不可用',
        },
      }
    }
    const locator = profile.voiceLocator || profile.voice_locator || {}
    return {
      provider,
      apiKey: 'local',
      model: profile.target_model || profile.targetModel || '',
      voice: locator.speaker || locator.sampleRef || locator.sample_ref || '',
      sampleRate: tts.sampleRate || 24000,
      localModelRuntime: tts.localModelRuntime,
      voiceLocator: locator,
    }
  }
  if (provider === 'listenhub') {
    const listenhub = tts.listenhub || {}
    const apiKey = String(listenhub.apiKey || '').trim()
    if (!apiKey) {
      return {
        error: {
          status: 503,
          code: 'studio_listenhub_unconfigured',
          message: '请先配置 ListenHub 密钥',
        },
      }
    }
    return {
      provider: 'listenhub',
      apiKey,
      model: profile.target_model || profile.targetModel || listenhub.model || 'flowtts',
      sampleRate: listenhub.sampleRate || tts.sampleRate || 24000,
      listenhubBaseUrl: listenhub.baseUrl || LISTENHUB_BASE,
    }
  }
  if (provider === 'gemini') {
    const gemini = tts.gemini || {}
    const apiKey = String(gemini.apiKey || '').trim()
    if (!apiKey) return { error: { status: 503, code: 'studio_gemini_unconfigured', message: '请先配置 Gemini API Key' } }
    const voice = remoteVoice(profile)
    if (!voice) return { error: { status: 400, code: 'studio_voice_missing', message: 'Gemini 音色缺少 voice ID' } }
    return { provider: 'gemini', apiKey, model: profile.target_model || profile.targetModel || gemini.model || 'gemini-3.8-flash-tts', voice, instruction: '', sampleRate: gemini.sampleRate || tts.sampleRate || 24000, geminiBaseUrl: gemini.geminiBaseUrl }
  }
  if (provider === 'fish') {
    const fish = tts.fish || {}
    const apiKey = String(fish.apiKey || '').trim()
    if (!apiKey) return { error: { status: 503, code: 'studio_fish_unconfigured', message: '请先配置 Fish Audio 密钥' } }
    const voice = remoteVoice(profile)
    if (!voice) return { error: { status: 400, code: 'studio_voice_missing', message: 'Fish 音色缺少 voice ID' } }
    return {
      provider: 'fish',
      apiKey,
      model: profile.target_model || profile.targetModel || 'drama-3',
      voice,
      sampleRate: tts.sampleRate || 24000,
      ...(fish.baseUrl ? { fishBaseUrl: fish.baseUrl } : {}),
    }
  }
  if (provider === 'minimax') {
    const minimax = tts.minimax || {}
    const apiKey = String(minimax.apiKey || '').trim()
    if (!apiKey) return { error: { status: 503, code: 'studio_minimax_unconfigured', message: '请先配置 MiniMax 密钥' } }
    const voice = remoteVoice(profile)
    if (!voice) return { error: { status: 400, code: 'studio_voice_missing', message: 'MiniMax 音色缺少 voice ID' } }
    return {
      provider: 'minimax',
      apiKey,
      model: profile.target_model || profile.targetModel || 'speech-2.8-hd',
      voice,
      sampleRate: tts.sampleRate || 24000,
      minimaxBaseUrl: minimax.baseUrl || 'https://api.minimaxi.com',
      ...(minimax.groupId ? { minimaxGroupId: minimax.groupId } : {}),
      minimaxLanguageBoost: minimax.languageBoost || 'Chinese',
    }
  }
  const apiKey = String(tts.apiKey || '').trim()
  if (!apiKey) {
    return {
      error: {
        status: 503,
        code: 'studio_tts_unconfigured',
        message: '请先配置通义语音密钥',
      },
    }
  }
  return {
    provider: 'dashscope',
    apiKey,
    model: profile.target_model || profile.targetModel || tts.model,
    sampleRate: tts.sampleRate || 24000,
    dashscopeWsUrl: tts.dashscopeWsUrl,
    dashscopeWorkspaceId: tts.dashscopeWorkspaceId || '',
    dashscopeRegion: tts.dashscopeRegion || 'cn-beijing',
  }
}
