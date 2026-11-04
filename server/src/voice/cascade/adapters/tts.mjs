import {
  resolveCascadeTtsProviderId,
} from '../../../../../shared/cascade-tts-plugins.mjs'
import { DashScopeTask } from './dashscope-ws.mjs'
import { createFishAudioSynthesizer } from './fish-tts.mjs'
import { createListenHubSynthesizer } from './listenhub-tts.mjs'
import { createMinimaxSynthesizer } from './minimax-tts.mjs'
import { createVoiceBoxSynthesizer } from './voicebox-tts.mjs'
import { createMacOsSaySynthesizer } from './macos-say-tts.mjs'
import { createLocalHttpTtsSynthesizer } from './local-http-tts.mjs'
import { createPiperSynthesizer } from './piper-tts.mjs'
import { createOmniVoiceSynthesizer } from './omnivoice-tts.mjs'
import { createLocalAudioCppSynthesizer } from './local-audiocpp-tts.mjs'
import { createGeminiSynthesizer } from './gemini-tts.mjs'
import { createStreamingAudioAdapter } from './audio-adapter.mjs'
import {
  QwenAudio31FlashSynthesizer,
  QwenAudio31NextSynthesizer,
} from '../../dashscope-audio-http.mjs'
import {
  QWEN_AUDIO_31_TTS_FLASH,
  QWEN_AUDIO_31_TTS_NEXT,
} from '../../../../../shared/qwen-audio-3.1.mjs'

// Streaming TTS adapter contract: one synthesizer per response.
//
//   const synthesizer = createSynthesizer(config, {
//     onAudio(pcmBuffer),     // PCM16 at config.tts.sampleRate
//     onTextBoundary({ textEnd, audioEndMs }), // optional, provider-confirmed;
//       // cumulative UTF-16 text offset and cumulative PCM duration in ms.
//       // Never infer this boundary from the time sendText() was called.
//   })
//   await synthesizer.start()
//   synthesizer.sendText('第一句。')
//   await synthesizer.finish()  // resolves when all audio has arrived
//   synthesizer.abort()         // barge-in: stop immediately
//
// Supplier metadata (env/defaults/labels) lives in shared/cascade-tts-plugins.mjs.
// This file only maps plugin id → synthesizer factory (the upload/access seam).

class DashScopeSynthesizer {
  constructor(cascadeConfig, { onAudio } = {}) {
    const { tts, dashscopeWsUrl } = cascadeConfig
    this.onAudio = onAudio
    this.aborted = false
    this.failure = null
    this.doneResolvers = []
    const instruction = String(tts.instruction || '').trim()
    // Qwen-Audio-3.0-TTS: natural-language direction via `instruction`;
    // fine-grained [whisper]/[laughing] tags travel inside sent text.
    // Official docs mark tag reliability highest on unidirectional streams —
    // duplex cascade still passes tags through unchanged for best effort.
    this.task = new DashScopeTask({
      url: dashscopeWsUrl,
      apiKey: tts.apiKey,
      taskGroup: 'audio',
      task: 'tts',
      function: 'SpeechSynthesizer',
      model: tts.model,
      parameters: {
        text_type: 'PlainText',
        voice: tts.voice,
        format: 'pcm',
        sample_rate: tts.sampleRate,
        ...(instruction ? { instruction } : {}),
      },
      onBinary: buffer => {
        if (!this.aborted) this.onAudio?.(buffer)
      },
      onError: error => {
        this.failure = this.failure || error
        this.resolveDone()
      },
      onFinished: () => this.resolveDone(),
    })
  }

  resolveDone() {
    while (this.doneResolvers.length) this.doneResolvers.shift()?.()
  }

  start() {
    return this.task.connect()
  }

  sendText(text) {
    if (this.aborted || !String(text).trim()) return
    this.task.continueTask({ text })
  }

  async finish({ timeoutMs = 30000 } = {}) {
    if (this.aborted) return
    if (!this.task.finished && !this.failure) {
      const wait = new Promise(resolve => {
        this.doneResolvers.push(resolve)
        const timer = setTimeout(resolve, timeoutMs)
        timer.unref?.()
      })
      this.task.finishTask()
      await wait
    }
    if (this.failure && !this.aborted) throw this.failure
  }

  abort() {
    this.aborted = true
    this.task.close()
    this.resolveDone()
  }
}

/** Runtime factories for registered cascade TTS plugins. */
export const TTS_PROVIDERS = {
  dashscope: (cascadeConfig, handlers) => {
    const model = String(cascadeConfig?.tts?.model || '')
    if (model === QWEN_AUDIO_31_TTS_NEXT) {
      return new QwenAudio31NextSynthesizer(cascadeConfig, handlers)
    }
    if (model === QWEN_AUDIO_31_TTS_FLASH && (cascadeConfig?.workspaceId || cascadeConfig?.dashscopeWorkspaceId)) {
      return new QwenAudio31FlashSynthesizer(cascadeConfig, handlers)
    }
    return new DashScopeSynthesizer(cascadeConfig, handlers)
  },
  voicebox: (cascadeConfig, handlers) => (
    createVoiceBoxSynthesizer(cascadeConfig, handlers)
  ),
  fish: (cascadeConfig, handlers) => (
    createFishAudioSynthesizer(cascadeConfig, handlers)
  ),
  listenhub: (cascadeConfig, handlers) => (
    createListenHubSynthesizer(cascadeConfig, handlers)
  ),
  minimax: (cascadeConfig, handlers) => (
    createMinimaxSynthesizer(cascadeConfig, handlers)
  ),
  'macos-say': (cascadeConfig, handlers) => (
    createMacOsSaySynthesizer(cascadeConfig, handlers)
  ),
  firered: (cascadeConfig, handlers) => (
    createLocalHttpTtsSynthesizer(cascadeConfig, handlers, {
      provider: 'firered',
      baseUrlKey: 'fireRedBaseUrl',
      defaultBaseUrl: 'http://127.0.0.1:8787',
    })
  ),
  breeze: (cascadeConfig, handlers) => (
    createLocalHttpTtsSynthesizer(cascadeConfig, handlers, {
      provider: 'breeze',
      baseUrlKey: 'breezeBaseUrl',
      defaultBaseUrl: 'http://127.0.0.1:8788',
    })
  ),
  ming: (cascadeConfig, handlers) => (
    createLocalHttpTtsSynthesizer(cascadeConfig, handlers, {
      provider: 'ming',
      baseUrlKey: 'mingBaseUrl',
      defaultBaseUrl: 'http://127.0.0.1:8000',
    })
  ),
  piper: (cascadeConfig, handlers) => createPiperSynthesizer(cascadeConfig, handlers),
  omnivoice: (cascadeConfig, handlers) => createOmniVoiceSynthesizer(cascadeConfig, handlers),
  'local-audiocpp': (cascadeConfig, handlers) => (
    createLocalAudioCppSynthesizer(cascadeConfig, handlers)
  ),
  gemini: (cascadeConfig, handlers) => (
    createGeminiSynthesizer(cascadeConfig, handlers)
  ),
}

export function listTtsProviders() {
  return Object.keys(TTS_PROVIDERS)
}

export function createSynthesizer(cascadeConfig, handlers) {
  const raw = String(cascadeConfig?.tts?.provider || 'dashscope')
  const key = resolveCascadeTtsProviderId(raw)
  const factory = TTS_PROVIDERS[key]
  if (!factory) {
    throw new Error(
      `不支持的级联 TTS 供应商：${raw}（可用：${listTtsProviders().join(', ')}）`,
    )
  }
  return factory(cascadeConfig, handlers)
}

const TTS_CAPABILITIES = {
  dashscope: { languages: ['zh', 'en'], stream: true, paralinguistic: true },
  fish: {
    languages: ['zh', 'en', 'ja', 'ko', 'de', 'es', 'fr'],
    clone: true,
    edit: true,
    paralinguistic: true,
    multiSpeaker: true,
    stream: true,
    longform: true,
  },
  minimax: { languages: ['zh', 'en'], clone: true, stream: true, longform: true },
  listenhub: { languages: ['zh', 'en'], longform: true },
  breeze: { languages: ['zh', 'en'], clone: true, design: true, edit: true, paralinguistic: true },
  firered: { languages: ['zh', 'en'], clone: true, longform: true },
  ming: {
    languages: ['zh', 'en', 'de', 'es', 'fr', 'ko', 'ja'],
    dialects: ['川渝话', '广粤话'],
    clone: true,
    design: true,
    paralinguistic: true,
    longform: true,
  },
  omnivoice: { languages: ['zh', 'en'], clone: true, design: true, dialects: ['中文方言'] },
  'local-audiocpp': {
    languages: ['多语言'],
    clone: true,
    design: true,
    longform: true,
    local: true,
  },
  piper: { languages: ['多语言'] },
  'macos-say': { languages: ['zh', 'en'] },
  voicebox: { languages: ['多语言'], clone: true, design: true },
  gemini: {
    languages: ['zh', 'en'],
    clone: true,
    design: true,
    paralinguistic: true,
    stream: false,
  },
}

/** Product-level adapter for batch and workflow surfaces. */
export function createTtsAudioAdapter(providerId, cascadeConfig = {}) {
  const key = resolveCascadeTtsProviderId(providerId || cascadeConfig?.tts?.provider)
  if (!TTS_PROVIDERS[key]) throw new Error(`不支持的级联 TTS 供应商：${providerId || key}`)
  return createStreamingAudioAdapter({
    id: `tts-${key}`,
    capabilities: TTS_CAPABILITIES[key] || {},
    sampleRate: Number(cascadeConfig?.tts?.sampleRate) || 24000,
    create: handlers => TTS_PROVIDERS[key](cascadeConfig, handlers),
    check: async () => {
      const local = ['macos-say', 'piper', 'omnivoice', 'local-audiocpp', 'voicebox', 'breeze', 'firered', 'ming'].includes(key)
      const apiKey = String(cascadeConfig?.tts?.apiKey || '').trim()
      if (!local && !apiKey) return { status: 'missing', detail: '云端语音服务缺少 API 密钥' }
      return { status: 'unverified', detail: local ? '本地执行器待烟测' : '密钥已配置，服务待验证' }
    },
    provenance: () => ({ provider: key, model: cascadeConfig?.tts?.model || null }),
  })
}
