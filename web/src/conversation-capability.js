const INPUT_LABELS = {
  text: '文字',
  audio: '语音',
  image: '图片',
  video: '视频',
  observation: '画面观察',
  nativeVideo: '原生视频',
}

const looksLikeEngineId = value => /qwen|asr|tts|flash|streaming|omni|realtime/i.test(value) && /[-_.]/.test(value)

export function friendlyStackLabel(model = {}) {
  const label = typeof model.label === 'string' ? model.label.trim() : ''
  const id = typeof model.id === 'string' ? model.id.trim() : ''
  if (label && label !== id && !looksLikeEngineId(label)) return label
  if (model.metadataStatus === 'current' && label) return label
  return ''
}

export function modelCapabilitySummary(model = {}, { gatewayReady = false, routeMatchesRuntime = true } = {}) {
  if (!gatewayReady) {
    return {
      state: 'offline',
      headline: '能力待连接',
      detail: '网关未连接，暂时无法读取当前语音栈能力。',
      items: [],
      modelId: '',
      action: 'catalogue',
    }
  }
  if (!routeMatchesRuntime) {
    return {
      state: 'pending',
      headline: '模式已切换',
      detail: '新的对话模式将在下次连接后生效。',
      items: [],
      modelId: '',
      action: 'catalogue',
    }
  }
  const modes = Array.isArray(model.modelInputModes) ? model.modelInputModes : []
  const items = modes.map(mode => ({ id: mode, label: INPUT_LABELS[mode] || mode })).filter(item => item.label)
  if (model.metadataStatus === 'current') {
    const name = friendlyStackLabel(model)
    return {
      state: 'ready',
      headline: name || '当前语音栈',
      detail: items.length ? items.map(item => item.label).join(' · ') : '已连接，服务未声明输入模式。',
      items,
      modelId: typeof model.id === 'string' ? model.id : '',
      action: null,
    }
  }
  const id = typeof model.id === 'string' ? model.id.trim() : ''
  return {
    state: id ? 'unknown' : 'missing',
    headline: id ? '能力摘要不可用' : '尚未获取模型',
    detail: id
      ? '当前服务未返回结构化能力。可在模型与配置查看支持范围。'
      : '连接后将显示识别、合成与工具能力。',
    items: [],
    modelId: id,
    action: 'catalogue',
  }
}

export const CAPABILITY_ENTRIES = [
  { id: 'gallery', label: '声音库', view: 'gallery' },
  { id: 'design', label: '声音设计', view: 'design' },
  { id: 'clone', label: '声音克隆', view: 'clone' },
  { id: 'launchpad', label: '合成', view: 'launchpad' },
  { id: 'catalogue', label: '模型与配置', view: 'catalogue' },
  { id: 'library', label: '资料库', view: 'library' },
  { id: 'memory', label: '查看记忆', view: 'memory' },
]
