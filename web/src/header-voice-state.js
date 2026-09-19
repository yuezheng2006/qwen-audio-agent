import { friendlyVoiceName, organizeVoiceProfiles } from './voice-gallery.js'
const clean = value => typeof value === 'string' ? value.trim() : ''

export const REALTIME_PROVIDER_LABELS = Object.freeze({
  cascade: '级联对话',
  dashscope: '通义实时',
  'speech-to-speech': '本机 Speech-to-Speech',
  s2s: '本机 Speech-to-Speech',
  'minicpm-o': '面壁 MiniCPM-o',
  minicpmo: '面壁 MiniCPM-o',
  stepfun: '阶跃实时',
  'gpt-live': 'GPT-Live',
  'google-live': 'Gemini Live',
})

export function realtimeProviderLabel(key, fallback = '') {
  const id = clean(key)
  return REALTIME_PROVIDER_LABELS[id] || clean(fallback) || id
}

export function providerOptions(providers = [], selected = '', runtimeProvider = '') {
  const seen = new Set()
  const options = []
  for (const item of Array.isArray(providers) ? providers : []) {
    const key = clean(item?.key)
    if (!key || seen.has(key)) continue
    seen.add(key)
    options.push({ value: key, label: realtimeProviderLabel(key, item.label) })
  }
  const effectiveSelected = seen.has(selected) ? selected : seen.has(runtimeProvider) ? runtimeProvider : ''
  return { options, effectiveSelected, followsDefault: !selected, label: options.find(item => item.value === effectiveSelected)?.label || '语音设置' }
}

// provider is the realtime route key. It is not the TTS service provider.
export function currentVoiceSummary({ active = {}, profiles = [], runtime = {}, provider = '' } = {}) {
  const route = clean(provider) || clean(runtime?.realtimeProvider) || clean(runtime?.frontendMode)
  if (!route) return { label: '尚未获取音色', id: '', provider: '', hasPreview: false, previewUrl: '', detail: '连接服务后显示当前模式与音色。' }
  if (route !== 'cascade') {
    const label = realtimeProviderLabel(route, '实时引擎')
    const local = route === 'minicpm-o' || route === 'speech-to-speech' || route === 'minicpmo' || route === 's2s'
    return {
      label,
      id: '',
      provider: route,
      hasPreview: false,
      previewUrl: '',
      detail: local
        ? `${label} 的音色由本机服务管理，不使用声音库。先在账号与密钥里填好服务地址，再保持该服务运行。`
        : '此模式没有返回独立音色信息；不能沿用级联模式的TTS音色。',
    }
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
    detail: id ? (profile ? '用于当前级联对话；播客页可以单独选择声音。' : '当前音色尚未关联声音库名称；详情保留完整音色ID。') : '服务尚未提供当前音色；不会默认选用声音库第一项。',
  }
}

export function conversationVoiceChoices(profiles = []) {
  return organizeVoiceProfiles(profiles)
}

export function speakerIdentityLabel(voice = {}) {
  return clean(voice.versionLabel) ? clean(voice.label) : ''
}

export function voiceChoiceSelected(profile, active = {}) {
  const id = clean(active?.voice)
  const service = clean(active?.provider)
  return Boolean(id && service && clean(profile?.remote_voice_id) === id && clean(profile?.provider) === service)
}

export function voiceSwitchPrompt({ from = '', to = '' } = {}) {
  const next = clean(to) || '新的对话人'
  const current = clean(from)
  const fromKnown = Boolean(current) && current !== '自定义音色' && current !== '尚未获取音色' && current !== '尚未设置'
  return {
    title: `切换到${next}？`,
    detail: fromKnown
      ? `将结束与${current}的当前会话，开启新会话。${next}会带上自己的音色、习惯和说话风格。`
      : `将结束当前会话并开启新会话。${next}会带上自己的音色、习惯和说话风格。`,
    confirm: '确认切换并开新会话',
    cancel: '取消',
  }
}

export function mergeVoiceProfilePayload(payload = {}, confirmed = null) {
  const next = payload && typeof payload === 'object' ? { ...payload } : { profiles: [], active: {} }
  const active = next.active && typeof next.active === 'object' ? { ...next.active } : {}
  const confirmedVoice = clean(confirmed?.voice)
  if (!confirmedVoice) return { ...next, active }
  const matches = clean(active.voice) === confirmedVoice
    && (!clean(confirmed?.provider) || clean(active.provider) === clean(confirmed.provider))
  return {
    ...next,
    active: matches
      ? active
      : {
        ...active,
        voice: confirmedVoice,
        provider: clean(confirmed?.provider) || active.provider || null,
      },
  }
}
