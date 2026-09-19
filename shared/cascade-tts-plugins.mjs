/**
 * Cascade TTS plugin catalog (metadata only).
 *
 * Base layers (config / gateway-mode / start scripts) only talk to this
 * registry. Provider-specific env keys, defaults, and labels live here.
 * Synthesizer factories stay in server/src/voice/cascade/adapters/.
 */

const plugins = new Map()
const aliases = new Map()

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

/** Map short Flash/Plus aliases onto hosted Qwen-Audio-3.0-TTS model ids. */
export function normalizeDashScopeTtsModel(raw) {
  const key = String(raw || '').trim().toLowerCase()
  if (!key || key === 'flash') return 'qwen-audio-3.0-tts-flash'
  if (key === 'plus') return 'qwen-audio-3.0-tts-plus'
  if (key === 'qwen-audio-3.0-tts' || key === 'qwen-audio-tts') {
    return 'qwen-audio-3.0-tts-flash'
  }
  return String(raw).trim()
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
  aliases: ['fishaudio', 'fish-audio'],
  preserve: true,
  cascadeLabel: 'Cascade（VAD→STT→LLM→Fish Audio S2.1）',
  envKeys: [
    'FISH_API_KEY',
    'FISH_REFERENCE_ID',
    'FISH_TTS_MODEL',
    'FISH_TTS_LATENCY',
    'FISH_API_BASE_URL',
  ],
  resolveConfig(env, { sharedKey }) {
    return {
      model: env.CASCADE_TTS_MODEL || env.FISH_TTS_MODEL || 's2.1-pro-free',
      voice: (
        env.CASCADE_TTS_VOICE_ID
        || env.CASCADE_TTS_VOICE
        || env.FISH_REFERENCE_ID
        || ''
      ),
      apiKey: env.CASCADE_TTS_API_KEY || env.FISH_API_KEY || sharedKey,
      fishBaseUrl: trimUrl(env.FISH_API_BASE_URL, 'https://api.fish.audio'),
      fishLatency: env.FISH_TTS_LATENCY || env.CASCADE_TTS_LATENCY || 'balanced',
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
