/**
 * Cascade TTS plugin catalog (metadata only).
 *
 * Base layers (config / gateway-mode / start scripts) only talk to this
 * registry. Provider-specific env keys, defaults, and labels live here.
 * Synthesizer factories stay in server/src/voice/cascade/adapters/.
 */

const plugins = new Map()
const aliases = new Map()

/** Fish Audio Drama 3 official API model identifier (2026-10-13 release). */
export const DEFAULT_FISH_TTS_MODEL = 'drama-3'

/** Ming-3.0-TTS default open-weight model identifier (2026-10-19 release). */
export const DEFAULT_MING_TTS_MODEL = 'inclusionAI/Ming-3.0-tts-0.5B'

export const MING_TTS_MODELS = Object.freeze([
  'inclusionAI/Ming-3.0-tts-0.5B',
  'inclusionAI/Ming-3.0-tts-tiny',
  'inclusionAI/Ming-3.0-audio-flash',
  'inclusionAI/Ming-3.0-audio-tiny',
])

export function normalizeMingTtsModel(raw) {
  const value = String(raw || '').trim()
  const key = value.toLowerCase()
  if (!key || key === '0.5b' || key === 'tts-0.5b' || key === 'ming-3.0-tts-0.5b') {
    return 'inclusionAI/Ming-3.0-tts-0.5B'
  }
  if (key === 'tiny' || key === 'tts-tiny' || key === 'ming-3.0-tts-tiny') {
    return 'inclusionAI/Ming-3.0-tts-tiny'
  }
  if (key === 'flash' || key === 'audio-flash' || key === 'ming-3.0-audio-flash') {
    return 'inclusionAI/Ming-3.0-audio-flash'
  }
  if (key === 'audio-tiny' || key === 'ming-3.0-audio-tiny') {
    return 'inclusionAI/Ming-3.0-audio-tiny'
  }
  return value
}

export function normalizeFishTtsModel(raw) {
  const value = String(raw || '').trim()
  const key = value.toLowerCase()
  if (!key || key === 'drama3' || key === 'drama-3') return DEFAULT_FISH_TTS_MODEL
  if (key === 'int4' || key === 'drama-3-int4') return 'fishaudio/drama-3-int4'
  return value
}

function trimUrl(value, fallback) {
  return String(value || fallback).replace(/\/+$/, '')
}

export function registerCascadeTtsPlugin(plugin) {
  if (!plugin?.id) throw new Error('cascade TTS plugin requires id')
  plugins.set(plugin.id, plugin)
  aliases.set(plugin.id, plugin.id)
  for (const alias of plugin.aliases || []) {
    aliases.set(String(alias).toLowerCase(), plugin.id)
  }
  return plugin
}

export function resolveCascadeTtsProviderId(raw, { fallback = 'dashscope' } = {}) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key) return fallback
  return aliases.get(key) || key
}

export function getCascadeTtsPlugin(providerId) {
  return plugins.get(providerId) || null
}

export function getCascadeTtsPlatformMetadata(providerId) {
  const platform = getCascadeTtsPlugin(providerId)?.platform
  return platform ? { ...platform } : null
}

export function listCascadeTtsPluginIds() {
  return [...plugins.keys()]
}

export function isPreservedCascadeTtsProvider(providerId) {
  return Boolean(getCascadeTtsPlugin(providerId)?.preserve)
}

export function listCascadeTtsPassthroughEnvKeys() {
  const keys = new Set([
    'CASCADE_TTS_PROVIDER',
    'CASCADE_TTS_MODEL',
    'CASCADE_TTS_VOICE_ID',
    'CASCADE_TTS_VOICE',
    'CASCADE_TTS_VOICE_LABEL',
    'CASCADE_TTS_API_KEY',
    'CASCADE_TTS_INSTRUCTION',
    'CASCADE_TTS_LATENCY',
    'CASCADE_TTS_SPEED',
    'CASCADE_TTS_PITCH',
    'CASCADE_TTS_VOLUME',
  ])
  for (const plugin of plugins.values()) {
    for (const key of plugin.envKeys || []) keys.add(key)
  }
  return [...keys]
}

export function resolveCascadeTtsPluginConfig(env = {}, sharedKey = '') {
  const provider = resolveCascadeTtsProviderId(env.CASCADE_TTS_PROVIDER)
  const plugin = getCascadeTtsPlugin(provider)
  const resolved = plugin?.resolveConfig?.(env, { sharedKey }) || {
    model: env.CASCADE_TTS_MODEL || 'qwen-audio-3.0-tts-flash',
    voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || 'longanhuan_v3.6',
    apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
  }
  const voiceLabel = String(env.CASCADE_TTS_VOICE_LABEL || '').trim() || null
  const speed = Number(env.CASCADE_TTS_SPEED)
  const pitch = Number(env.CASCADE_TTS_PITCH)
  const vol = Number(env.CASCADE_TTS_VOLUME)
  return {
    provider,
    sampleRate: 24000,
    ...resolved,
    voiceLabel,
    ...(Number.isFinite(speed) ? { speed } : {}),
    ...(Number.isFinite(pitch) ? { pitch } : {}),
    ...(Number.isFinite(vol) ? { vol } : {}),
  }
}

export function cascadeTtsVoiceDisplayName(voiceId = '', { provider } = {}) {
  const id = String(voiceId || '')
  if (!id) return '未配置'
  const providerId = resolveCascadeTtsProviderId(provider, { fallback: '' })
  const plugin = getCascadeTtsPlugin(providerId)
  if (plugin?.displayName) return plugin.displayName(id)
  if (id.includes('fenggetts') || id.includes('fengge')) return '峰哥复刻'
  if (id === 'longanqian') return '龙安茜（系统）'
  if (id === 'longanhuan_v3.6') return '龙安欢（系统）'
  return id.length > 28 ? `${id.slice(0, 12)}…${id.slice(-8)}` : id
}

export function cascadeTtsModeLabel(providerId) {
  const plugin = getCascadeTtsPlugin(providerId)
  return plugin?.cascadeLabel || 'Cascade（VAD→STT→LLM→Qwen-Audio-TTS）'
}

export function resolvePreservedCascadeTtsEnv(providerId, sources = {}) {
  const plugin = getCascadeTtsPlugin(providerId)
  if (!plugin?.preserve) return null
  const env = { ...sources }
  const resolved = plugin.resolveConfig(env, { sharedKey: '' })
  const out = {
    CASCADE_TTS_PROVIDER: providerId,
  }
  if (resolved.model) out.CASCADE_TTS_MODEL = resolved.model
  if (resolved.voice) out.CASCADE_TTS_VOICE_ID = resolved.voice
  return out
}

function shortLabel(prefix, id, head = 8, tail = 6) {
  return id.length > 28
    ? `${prefix} ${id.slice(0, head)}…${id.slice(-tail)}`
    : `${prefix} ${id}`
}

/** Map short aliases onto hosted Qwen-Audio TTS model ids. Bare `flash` stays 3.0. */
export function normalizeDashScopeTtsModel(raw) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key || key === 'flash') return 'qwen-audio-3.0-tts-flash'
  if (key === 'plus') return 'qwen-audio-3.0-tts-plus'
  if (key === 'qwen-audio-3.0-tts' || key === 'qwen-audio-tts') {
    return 'qwen-audio-3.0-tts-flash'
  }
  if (key === '3.1' || key === '3.1-flash' || key === 'qwen-audio-3.1-tts') {
    return 'qwen-audio-3.1-tts-flash'
  }
  if (key === '3.1-next' || key === 'tts-next') return 'qwen-audio-3.1-tts-next'
  return String(raw).trim()
}

export const DRAMA_TENSORFOLD_MODEL = 'fishaudio/drama-3'
export const DRAMA_TENSORFOLD_URL = 'http://127.0.0.1:18793'

export function isDramaTensorfoldRuntime(env = {}) {
  const runtime = String(env.FISH_TTS_RUNTIME || env.CASCADE_TTS_PROVIDER || '').trim().toLowerCase()
  if (runtime === 'tensorfold' || runtime === 'drama-tensorfold') return true
  const model = String(env.CASCADE_TTS_MODEL || env.FISH_TTS_MODEL || '').trim().toLowerCase()
  return model === 'tensorfold' || model === 'drama-tensorfold'
}

function tensorfoldReferences(raw) {
  if (!raw.startsWith('[')) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(item => item && Array.isArray(item.vq_codes) && item.vq_codes.length)
      .map(item => ({
        text: String(item.text || '').trim(),
        vq_codes: item.vq_codes,
      }))
  } catch {
    return []
  }
}

registerCascadeTtsPlugin({
  id: 'dashscope',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  },
  aliases: [],
  preserve: false,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Qwen-Audio-TTS）',
  envKeys: ['CASCADE_TTS_INSTRUCTION', 'CASCADE_TTS_SPEED', 'CASCADE_TTS_PITCH', 'CASCADE_TTS_VOLUME'],
  resolveConfig(env, { sharedKey }) {
    const instruction = String(env.CASCADE_TTS_INSTRUCTION || '').trim()
    return {
      // Flash = realtime; Plus = higher quality. Inline tags go in text body.
      model: normalizeDashScopeTtsModel(
        env.CASCADE_TTS_MODEL || 'qwen-audio-3.0-tts-flash',
      ),
      voice: (
        env.CASCADE_TTS_VOICE_ID
        || env.CASCADE_TTS_VOICE
        || 'longanhuan_v3.6'
      ),
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
      speed: env.CASCADE_TTS_SPEED,
      pitch: env.CASCADE_TTS_PITCH,
      volume: env.CASCADE_TTS_VOLUME,
      ...(instruction ? { instruction } : {}),
    }
  },
  displayName(id) {
    if (id.includes('fenggetts') || id.includes('fengge')) return '峰哥复刻'
    if (id === 'longanqian') return '龙安茜（系统）'
    if (id === 'longanhuan_v3.6') return '龙安欢（系统）'
    return id.length > 28 ? `${id.slice(0, 12)}…${id.slice(-8)}` : id
  },
})

registerCascadeTtsPlugin({
  id: 'voicebox',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  },
  aliases: [],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→VoiceBox）',
  envKeys: ['VOICEBOX_BASE_URL'],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || undefined,
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
      voiceboxBaseUrl: trimUrl(env.VOICEBOX_BASE_URL, 'http://127.0.0.1:17493'),
    }
  },
  displayName(id) {
    return id.length > 28 ? `VoiceBox ${id.slice(0, 8)}…${id.slice(-6)}` : `VoiceBox ${id}`
  },
})

registerCascadeTtsPlugin({
  id: 'macos-say',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'local-native',
    dataBoundary: 'local',
  },
  aliases: ['system', 'macos', 'macos-system'],
  preserve: false,
  cascadeLabel: 'Cascade（本机系统语音）',
  envKeys: ['MACOS_SAY_VOICE'],
  resolveConfig(env, { sharedKey }) {
    return {
      model: 'macos-say',
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || env.MACOS_SAY_VOICE || 'Ting-Ting',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
    }
  },
  displayName(id) {
    return `系统语音 ${id || 'Ting-Ting'}`
  },
})

registerCascadeTtsPlugin({
  id: 'fish',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  },
  aliases: ['fishaudio', 'fish-audio', 'drama-3', 'fish-drama-3', 'tensorfold', 'drama-tensorfold'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Fish Audio Drama 3）',
  envKeys: [
    'FISH_API_KEY',
    'FISH_REFERENCE_ID',
    'FISH_TTS_MODEL',
    'FISH_TTS_LATENCY',
    'FISH_API_BASE_URL',
    'FISH_REF_AUDIO',
    'FISH_REF_TEXT',
    'FISH_REFERENCES',
    'FISH_PREVIOUS_TAKES',
    'FISH_SGLANG_OMNI',
    'FISH_TTS_RUNTIME',
    'FISH_TENSORFOLD_VOICE',
    'TENSORFOLD_TTS_URL',
  ],
  resolveConfig(env, { sharedKey }) {
    const refAudio = String(env.FISH_REF_AUDIO || '').trim()
    const refText = String(env.FISH_REF_TEXT || '').trim()
    const rawReferences = String(env.FISH_REFERENCES || '').trim()
    let fishReferences = []
    if (rawReferences.startsWith('[')) {
      try {
        const parsed = JSON.parse(rawReferences)
        if (Array.isArray(parsed)) {
          fishReferences = parsed
            .filter(item => item && String(item.audio_path || '').trim())
            .map(item => ({
              audio_path: String(item.audio_path).trim(),
              text: String(item.text || '').trim(),
            }))
        }
      } catch {
        fishReferences = []
      }
    }
    if (!fishReferences.length && refAudio) {
      fishReferences = [{ audio_path: refAudio, text: refText }]
    }
    const rawPreviousTakes = String(env.FISH_PREVIOUS_TAKES || '').trim()
    let fishPreviousTakes = []
    if (rawPreviousTakes) {
      if (rawPreviousTakes.startsWith('[')) {
        try {
          const parsed = JSON.parse(rawPreviousTakes)
          if (Array.isArray(parsed)) {
            fishPreviousTakes = parsed.map(item => String(item || '').trim()).filter(Boolean)
          }
        } catch {
          fishPreviousTakes = [rawPreviousTakes]
        }
      } else {
        fishPreviousTakes = [rawPreviousTakes]
      }
    }
    const sglangOmni = ['1', 'true', 'yes', 'on'].includes(
      String(env.FISH_SGLANG_OMNI || '').trim().toLowerCase(),
    )
    const tensorfold = isDramaTensorfoldRuntime(env)
    const requestedModel = normalizeFishTtsModel(
      env.CASCADE_TTS_MODEL || env.FISH_TTS_MODEL || DEFAULT_FISH_TTS_MODEL,
    )
    const tensorfoldClips = tensorfold ? tensorfoldReferences(rawReferences) : []
    return {
      model: tensorfold
        ? (requestedModel === 'tensorfold' || requestedModel === 'drama-tensorfold' || requestedModel === DEFAULT_FISH_TTS_MODEL
          ? DRAMA_TENSORFOLD_MODEL
          : requestedModel)
        : requestedModel,
      voice: tensorfold
        ? (env.FISH_TENSORFOLD_VOICE || env.CASCADE_TTS_VOICE || '')
        : (
          env.CASCADE_TTS_VOICE_ID
          || env.CASCADE_TTS_VOICE
          || env.FISH_REFERENCE_ID
          || ''
        ),
      apiKey: env.CASCADE_TTS_API_KEY || env.FISH_API_KEY || sharedKey,
      fishBaseUrl: trimUrl(
        env.FISH_API_BASE_URL || (tensorfold ? env.TENSORFOLD_TTS_URL : ''),
        tensorfold ? DRAMA_TENSORFOLD_URL : 'https://api.fish.audio',
      ),
      fishLatency: env.FISH_TTS_LATENCY || env.CASCADE_TTS_LATENCY || 'balanced',
      ...(tensorfold ? { sampleRate: 44100, fishTensorfold: true } : {}),
      ...(tensorfold
        ? (tensorfoldClips.length ? { fishTensorfoldReferences: tensorfoldClips } : {})
        : {
          ...(fishReferences.length ? { fishReferences } : {}),
          ...(fishPreviousTakes.length ? { fishPreviousTakes } : {}),
          ...(sglangOmni ? { fishSglangOmni: true } : {}),
        }),
    }
  },
  displayName(id) {
    return shortLabel('Fish', id)
  },
})

registerCascadeTtsPlugin({
  id: 'firered',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  },
  aliases: ['fireredtts', 'firered-tts'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→FireRedTTS2）',
  envKeys: ['FIRERED_TTS_URL', 'FIRERED_TTS_MODEL'],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || env.FIRERED_TTS_MODEL || 'FireRedTTS2',
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
      fireRedBaseUrl: trimUrl(env.FIRERED_TTS_URL, 'http://127.0.0.1:8787'),
    }
  },
  displayName(id) {
    return shortLabel('FireRed', id)
  },
})

registerCascadeTtsPlugin({
  id: 'breeze',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize', 'speech.streaming'],
    runtime: 'local-native',
    dataBoundary: 'local',
  },
  aliases: ['breezetts', 'breeze-tts', 'breeze-tts-2'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Breeze-TTS-2）',
  envKeys: ['BREEZE_TTS_URL', 'BREEZE_TTS_MODEL'],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || env.BREEZE_TTS_MODEL || 'Breeze-TTS-2',
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
      breezeBaseUrl: trimUrl(env.BREEZE_TTS_URL, 'http://127.0.0.1:8788'),
    }
  },
  displayName(id) {
    return shortLabel('Breeze', id)
  },
})

registerCascadeTtsPlugin({
  id: 'ming',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: [
      'speech.synthesize',
      'speech.voice-clone',
      'speech.voice-design',
    ],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  },
  aliases: ['ming-tts', 'ming3', 'ming-3.0', 'ming-3.0-tts'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Ming-3.0-TTS）',
  envKeys: [
    'MING_TTS_URL',
    'MING_TTS_MODEL',
    'MING_TTS_TASK',
    'MING_TTS_REF_AUDIO',
    'MING_TTS_REF_TEXT',
    'MING_TTS_DIALECT',
    'CASCADE_TTS_INSTRUCTION',
    'CASCADE_TTS_SPEED',
    'CASCADE_TTS_PITCH',
    'CASCADE_TTS_VOLUME',
  ],
  resolveConfig(env, { sharedKey }) {
    const instruction = String(env.CASCADE_TTS_INSTRUCTION || '').trim()
    const refAudio = String(env.MING_TTS_REF_AUDIO || '').trim()
    const refText = String(env.MING_TTS_REF_TEXT || '').trim()
    const task = String(env.MING_TTS_TASK || '').trim()
    const dialect = String(env.MING_TTS_DIALECT || '').trim()
    return {
      model: normalizeMingTtsModel(
        env.CASCADE_TTS_MODEL || env.MING_TTS_MODEL || DEFAULT_MING_TTS_MODEL,
      ),
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
      mingBaseUrl: trimUrl(env.MING_TTS_URL, 'http://127.0.0.1:8000'),
      sampleRate: 44100,
      ...(instruction ? { instruction } : {}),
      ...(refAudio ? { refAudio } : {}),
      ...(refText ? { refText } : {}),
      ...(task ? { task } : {}),
      ...(dialect ? { dialect } : {}),
    }
  },
  displayName(id) {
    return shortLabel('Ming', id)
  },
})

registerCascadeTtsPlugin({
  id: 'listenhub',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  },
  aliases: ['listen-hub', 'marswave', 'flowtts'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→ListenHub）',
  envKeys: [
    'LISTENHUB_API_KEY',
    'LISTENHUB_SPEAKER_ID',
    'LISTENHUB_TTS_MODEL',
    'LISTENHUB_API_BASE_URL',
  ],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || env.LISTENHUB_TTS_MODEL || 'flowtts',
      voice: (
        env.CASCADE_TTS_VOICE_ID
        || env.CASCADE_TTS_VOICE
        || env.LISTENHUB_SPEAKER_ID
        || ''
      ),
      apiKey: env.CASCADE_TTS_API_KEY || env.LISTENHUB_API_KEY || sharedKey,
      listenhubBaseUrl: trimUrl(
        env.LISTENHUB_API_BASE_URL,
        'https://api.marswave.ai',
      ),
    }
  },
  displayName(id) {
    return shortLabel('ListenHub', id, 10, 6)
  },
})

registerCascadeTtsPlugin({
  id: 'minimax',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  },
  aliases: ['minimaxi'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→MiniMax）',
  envKeys: [
    'MINIMAX_API_KEY',
    'MINIMAX_VOICE_ID',
    'MINIMAX_MODEL',
    'MINIMAX_API_BASE_URL',
    'MINIMAX_GROUP_ID',
    'MINIMAX_LANGUAGE_BOOST',
    'CASCADE_TTS_SPEED',
    'CASCADE_TTS_PITCH',
    'CASCADE_TTS_VOLUME',
  ],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || env.MINIMAX_MODEL || 'speech-02-turbo',
      voice: (
        env.CASCADE_TTS_VOICE_ID
        || env.CASCADE_TTS_VOICE
        || env.MINIMAX_VOICE_ID
        || ''
      ),
      apiKey: env.CASCADE_TTS_API_KEY || env.MINIMAX_API_KEY || sharedKey,
      minimaxBaseUrl: trimUrl(
        env.MINIMAX_API_BASE_URL,
        'https://api.minimaxi.com',
      ),
      minimaxGroupId: String(env.MINIMAX_GROUP_ID || '').trim(),
      minimaxLanguageBoost: env.MINIMAX_LANGUAGE_BOOST || 'Chinese',
      speed: env.CASCADE_TTS_SPEED,
      pitch: env.CASCADE_TTS_PITCH,
      volume: env.CASCADE_TTS_VOLUME,
    }
  },
  displayName(id) {
    return shortLabel('MiniMax', id)
  },
})

export function normalizeGeminiTtsModel(raw) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key || key === 'flash' || key === 'gemini-3.8-flash-tts') return 'gemini-3.8-flash-tts'
  if (key === 'flash-lite' || key === 'lite' || key === 'gemini-3.8-flash-lite-tts') {
    return 'gemini-3.8-flash-lite-tts'
  }
  return String(raw).trim()
}

registerCascadeTtsPlugin({
  id: 'gemini',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize', 'speech.voice-design', 'speech.voice-clone'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  },
  aliases: ['gemini-tts', 'google-tts', 'gemini-flash-tts'],
  preserve: false,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Gemini 3.8 Flash TTS）',
  envKeys: [
    'GOOGLE_API_KEY',
    'GEMINI_API_KEY',
    'GOOGLE_LIVE_API_KEY',
    'GEMINI_TTS_MODEL',
    'GEMINI_TTS_VOICE',
    'GEMINI_TTS_STYLE',
    'GEMINI_API_BASE_URL',
  ],
  resolveConfig(env) {
    const model = normalizeGeminiTtsModel(
      env.GEMINI_TTS_MODEL || env.CASCADE_TTS_MODEL || 'gemini-3.8-flash-tts',
    )
    return {
      model,
      voice: (
        env.CASCADE_TTS_VOICE_ID
        || env.CASCADE_TTS_VOICE
        || env.GEMINI_TTS_VOICE
        || 'Kore'
      ),
      apiKey: (
        env.GOOGLE_API_KEY
        || env.GEMINI_API_KEY
        || env.GOOGLE_LIVE_API_KEY
        || env.CASCADE_TTS_API_KEY
        || ''
      ),
      instruction: String(env.GEMINI_TTS_STYLE || env.CASCADE_TTS_INSTRUCTION || '').trim(),
      geminiBaseUrl: trimUrl(
        env.GEMINI_API_BASE_URL,
        'https://generativelanguage.googleapis.com/v1beta',
      ),
    }
  },
  displayName(id) {
    return id ? `Gemini · ${id}` : 'Gemini 预置音色'
  },
})

registerCascadeTtsPlugin({
  id: 'omnivoice',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize', 'speech.voice-clone', 'speech.voice-design'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  },
  aliases: ['omni-voice'],
  preserve: false,
  cascadeLabel: '本地 OmniVoice（克隆 / 设计）',
  envKeys: ['OMNIVOICE_BIN', 'OMNIVOICE_MODEL', 'OMNIVOICE_REF_AUDIO', 'OMNIVOICE_REF_TEXT'],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.OMNIVOICE_MODEL || env.CASCADE_TTS_MODEL || 'k2-fsa/OmniVoice',
      voice: env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      refAudio: env.OMNIVOICE_REF_AUDIO || '',
      refText: env.OMNIVOICE_REF_TEXT || '',
      apiKey: env.CASCADE_TTS_API_KEY || sharedKey,
    }
  },
  displayName(id) {
    return id ? `OmniVoice · ${id}` : 'OmniVoice 自动音色'
  },
})

registerCascadeTtsPlugin({
  id: 'local-audiocpp',
  platform: {
    platformApiVersion: '0.1',
    platformCapabilities: [
      'speech.synthesize',
      'speech.voice-clone',
      'speech.voice-design',
      'model.install',
    ],
    runtime: 'local-managed',
    dataBoundary: 'local',
  },
  aliases: ['audio-cpp', 'audiocpp', 'local-model'],
  preserve: false,
  cascadeLabel: '本地模型（audio.cpp）',
  envKeys: [
    'LOCAL_AUDIOCPP_MODEL_ID',
    'LOCAL_AUDIOCPP_SPEAKER',
    'LOCAL_AUDIOCPP_REFERENCE_AUDIO',
    'LOCAL_AUDIOCPP_REFERENCE_TEXT',
  ],
  resolveConfig(env) {
    return {
      model: env.LOCAL_AUDIOCPP_MODEL_ID || env.CASCADE_TTS_MODEL || 'omnivoice-q8',
      voice: env.LOCAL_AUDIOCPP_SPEAKER || env.CASCADE_TTS_VOICE_ID || env.CASCADE_TTS_VOICE || '',
      referenceAudio: env.LOCAL_AUDIOCPP_REFERENCE_AUDIO || '',
      referenceText: env.LOCAL_AUDIOCPP_REFERENCE_TEXT || '',
      instruction: env.CASCADE_TTS_INSTRUCTION || '',
      local: true,
    }
  },
  displayName(id) {
    return id ? `本地模型 · ${id}` : '本地模型'
  },
})
