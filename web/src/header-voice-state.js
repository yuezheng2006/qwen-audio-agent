import { friendlyVoiceName } from './voice-gallery.js'
const clean = value => typeof value === 'string' ? value.trim() : ''

export function providerOptions(providers = [], selected = '', runtimeProvider = '') {
  const seen = new Set()
  const options = []
  for (const item of Array.isArray(providers) ? providers : []) {
    const key = clean(item?.key)
    if (!key || seen.has(key)) continue
    seen.add(key)
    options.push({ value: key, label: key === 'cascade' ? '级联对话' : key === 'dashscope' ? '实时对话' : clean(item.label) || key })
  }
  const effectiveSelected = seen.has(selected) ? selected : seen.has(runtimeProvider) ? runtimeProvider : ''
  return { options, effectiveSelected, followsDefault: !selected, label: options.find(item => item.value === effectiveSelected)?.label || '语音设置' }
}

// provider is the realtime route key. It is not the TTS service provider.
export function currentVoiceSummary({ active = {}, profiles = [], runtime = {}, provider = '' } = {}) {
  const route = clean(provider) || clean(runtime?.realtimeProvider) || clean(runtime?.frontendMode)
  if (!route) return { label: '尚未获取音色', id: '', provider: '', hasPreview: false, previewUrl: '', detail: '连接服务后显示当前模式与音色。' }
  if (route !== 'cascade') {
    return { label: '由实时引擎管理', id: '', provider: route, hasPreview: false, previewUrl: '', detail: '此模式没有返回独立音色信息；不能沿用级联模式的TTS音色。' }
  }
  const id = clean(active?.voice) || clean(runtime?.cascade?.voice)
  const service = clean(active?.provider) || clean(runtime?.cascade?.ttsProvider)
  const profile = (Array.isArray(profiles) ? profiles : []).find(item => id && service && clean(item.remote_voice_id) === id && clean(item.provider) === service)
  const cachedPath = profile?.id ? `/api/voice/profiles/${encodeURIComponent(profile.id)}/preview` : ''
  const hasPreview = Boolean(cachedPath && (profile.has_preview === true || profile.preview_url === cachedPath))
  return {
    label: clean(profile?.label) ? friendlyVoiceName(profile) : (id ? '自定义音色' : '尚未获取音色'),
    versionLabel: clean(profile?.label),
    id,
    provider: service,
    hasPreview,
    previewUrl: hasPreview ? cachedPath : '',
    detail: id ? (profile ? '用于当前级联对话；合成页可以单独选择声音。' : '当前音色尚未关联声音库名称；详情保留完整音色ID。') : '服务尚未提供当前音色；不会默认选用声音库第一项。',
  }
}
