import {
  normalizeDashScopeTtsModel,
  normalizeMingTtsModel,
} from '../../shared/cascade-tts-plugins.mjs'

const SERVICES = {
  dashscope: { label: '通义语音', key: 'DASHSCOPE_API_KEY', description: '可用录音创建音色。' },
  fish: { label: 'Fish Audio', key: 'FISH_API_KEY', description: '导入已有音色 ID，或通过 SGLang-Omni 零样本克隆与多角色合成。' },
  ming: { label: 'Ming-3.0 TTS', key: 'MING_TTS_URL', description: 'TTS 0.5B / Tiny 支持克隆、文本声音设计、情绪与节奏；Audio Flash / Tiny 为理解模型。这里只是 sidecar 模型 ID，本机不安装权重。' },
  minimax: { label: 'MiniMax', key: 'MINIMAX_API_KEY', description: '导入已有音色 ID。' },
  listenhub: { label: 'ListenHub', key: 'LISTENHUB_API_KEY', description: '播客生成，或导入说话人 ID。' },
  gemini: { label: 'Gemini Audio', key: 'GOOGLE_API_KEY', description: '需要参考音频和同一说话人的 consent 音频。' },
}

export function dataBoundaryCopy(boundary) {
  if (boundary === 'local') return { label: '音频留在本机', tone: 'ok' }
  if (boundary === 'local-first') return { label: '优先本机，必要时才离机', tone: 'neutral' }
  return { label: '录音会离开本机', tone: 'warn' }
}

export function cloneProviderInfo(id, services) {
  const info = SERVICES[id] || { label: '其他服务', description: '查看该服务返回的能力说明。' }
  const configured = services && Object.hasOwn(services, info.key) ? services[info.key] === true : null
  const status = configured === null ? '待检测' : configured ? '已配置' : '未配置'
  const tone = configured === null ? 'neutral' : configured ? 'ok' : 'warn'
  return { ...info, configured, status, tone }
}

export function cloneProviderOptions(ids) {
  return ids.map(id => {
    const info = cloneProviderInfo(id)
    return { value: id, label: info.label }
  })
}

const MODELS = {
  dashscope: [
    { value: 'qwen-audio-3.1-tts-flash', label: '3.1 Flash' },
    { value: 'qwen-audio-3.1-tts-plus', label: '3.1 Plus' },
    { value: 'qwen-audio-3.0-tts-flash', label: '3.0 Flash' },
    { value: 'qwen-audio-3.0-tts-plus', label: '3.0 Plus' },
  ],
  fish: [
    { value: 'drama-3', label: 'Drama 3' },
    { value: 's2.1-pro', label: 'S2.1' },
    { value: 's2.1-pro-free', label: 'S2.1 免费' },
    { value: 's2-pro', label: 'S2' },
    { value: 's1', label: 'S1' },
  ],
  minimax: [
    { value: 'speech-2.8-hd', label: '2.8 HD' },
    { value: 'speech-2.8-turbo', label: '2.8 Turbo' },
    { value: 'speech-2.6-hd', label: '2.6 HD' },
    { value: 'speech-02-hd', label: '02 HD' },
    { value: 'speech-02-turbo', label: '02 Turbo' },
  ],
  listenhub: [
    { value: 'flowtts', label: 'FlowTTS' },
  ],
  gemini: [
    { value: 'gemini-3.8-flash-tts', label: 'Flash TTS' },
    { value: 'gemini-3.8-flash-lite-tts', label: 'Flash-Lite TTS' },
  ],
  ming: [
    { value: 'inclusionAI/Ming-3.0-tts-0.5B', label: '0.5B Dense' },
    { value: 'inclusionAI/Ming-3.0-tts-tiny', label: 'Tiny MoE' },
    { value: 'inclusionAI/Ming-3.0-audio-flash', label: 'Audio Flash' },
    { value: 'inclusionAI/Ming-3.0-audio-tiny', label: 'Audio Tiny' },
  ],
}

export function normalizeCloneModel(provider, raw) {
  const value = String(raw || '').trim()
  if (provider === 'dashscope') return normalizeDashScopeTtsModel(value)
  if (provider === 'ming') return normalizeMingTtsModel(value)
  return value
}

function isCatalogModel(provider, value) {
  return (MODELS[provider] || []).some(item => item.value === value)
}

function isForeignCloneModel(provider, value) {
  const raw = String(value || '').trim()
  if (!raw) return false
  return Object.entries(MODELS).some(([id, list]) => (
    id !== provider && list.some(item => item.value === raw || item.value === normalizeCloneModel(id, raw))
  ))
}

export function resolveCloneModel(provider, current) {
  const catalog = MODELS[provider] || []
  const normalized = normalizeCloneModel(provider, current)
  if (isCatalogModel(provider, normalized)) return normalized
  if (normalized && !isForeignCloneModel(provider, current)) return normalized
  return catalog[0]?.value || ''
}

export function cloneModelOptions(provider, current) {
  const catalog = MODELS[provider] || []
  const resolved = resolveCloneModel(provider, current)
  if (resolved && !isCatalogModel(provider, resolved)) {
    return [...catalog, { value: resolved, label: resolved }]
  }
  return catalog
}

export function cloneModelLabel(provider, current) {
  const value = resolveCloneModel(provider, current)
  return cloneModelOptions(provider, current).find(item => item.value === value)?.label || value
}
