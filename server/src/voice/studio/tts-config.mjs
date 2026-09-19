/** Studio narration uses DashScope or ListenHub, independently of conversation cascade. */

import { isStudioSynthesisProvider } from '../../../../shared/studio-synthesis.mjs'

const LISTENHUB_BASE = 'https://api.marswave.ai'

export function studioTtsConfig(config = {}) {
  const current = config.cascade?.tts || {}
  const dashscope = current.provider === 'dashscope' ? current : {}
  const listenhub = current.provider === 'listenhub' ? current : {}
  return {
    provider: 'dashscope',
    apiKey: dashscope.apiKey || config.dashscopeApiKey || '',
    model: dashscope.model || 'qwen-audio-3.0-tts-flash',
    voice: dashscope.voice || '',
    sampleRate: dashscope.sampleRate || 24000,
    dashscopeWsUrl: dashscope.dashscopeWsUrl,
    listenhub: {
      apiKey: listenhub.apiKey || config.listenhubApiKey || '',
      model: listenhub.model || 'flowtts',
      voice: listenhub.voice || '',
      sampleRate: listenhub.sampleRate || 24000,
      baseUrl: listenhub.listenhubBaseUrl || config.listenhubBaseUrl || LISTENHUB_BASE,
    },
  }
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
  }
}
