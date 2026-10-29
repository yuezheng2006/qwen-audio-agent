/** Curated celebrity clones (denoise finals). Non-denoise variants are drafts. */
import { apiUrl } from './app-paths.js'
import { nativeGatewayOrigin } from './desktop-bridge.js'
import { voiceTrainingFromLabel } from '../../shared/voice-persona-training.mjs'

export { isStudioReadyProfile, isStudioSynthesisProvider } from '../../shared/studio-synthesis.mjs'

export const CURATED_CELEB_NAMES = [
  '刘震云',
  '罗永浩',
  '雷军',
  '马云',
  '白岩松',
  '单田芳',
  '马季',
  '刘强东',
  '马化腾',
  '张一鸣',
  '郭德纲',
  '赵本山',
  '赵丽蓉',
  // kept only for draft/demoted matching:
  '周迅',
  '黄渤',
  '徐峥',
  '林志玲',
  '冯巩',
]

/**
 * Removed from gallery after QA — likeness failed / unused / bad source audio.
 * Hidden even with 「降噪」label; profiles are also deleted from disk.
 */
export const DEMOTED_CELEB_NAMES = ['周迅', '黄渤', '徐峥', '林志玲', '冯巩']

export function celebNameFromLabel(label) {
  const text = String(label || '').trim()
  // Longer names first so prefixes don't steal (none today, but keep stable)
  const names = [...CURATED_CELEB_NAMES].sort((a, b) => b.length - a.length)
  return names.find(name => text === name || text.startsWith(`${name}·`)) || ''
}

/** Experimental / poorer celeb samples kept for history but hidden in the gallery. */
export function isDraftCelebVoice(profile) {
  const label = String(profile?.label || '').trim()
  const celeb = celebNameFromLabel(label)
  if (!celeb) return false
  if (DEMOTED_CELEB_NAMES.includes(celeb)) return true
  return !label.includes('降噪')
}

export function rankVoiceProfile(profile) {
  const label = String(profile?.label || '')
  let score = 0
  if (profile?.favorite) score += 120
  if (label.includes('降噪')) score += 100
  if (celebNameFromLabel(label) && !DEMOTED_CELEB_NAMES.includes(celebNameFromLabel(label))) {
    score += 40
  }
  if (profile?.status === 'confirmed') score += 10
  if (profile?.provider === 'dashscope') score += 5
  return score
}

/** Truncate transport IDs for chrome; keep the full value in title / 详情. */
export function shortTechnicalId(id, { head = 10, tail = 6 } = {}) {
  const text = String(id || '').trim()
  if (!text) return ''
  if (text.length <= head + tail + 1) return text
  return `${text.slice(0, head)}…${text.slice(-tail)}`
}

/** Short display name: 郭德纲·划船·降噪 → 郭德纲 */
export function friendlyVoiceName(profile) {
  const label = String(profile?.label || '').trim()
  const celeb = celebNameFromLabel(label)
  if (celeb) return celeb
  if (label.includes('·')) return label.split('·')[0].trim() || label
  return label
    || String(profile?.remote_voice_id || '').trim()
    || '未命名音色'
}

export function previewUrlFor(profile) {
  if (profile?.preview_url) return apiUrl(profile.preview_url)
  if (profile?.has_preview && profile?.id) {
    return apiUrl(`voice/profiles/${encodeURIComponent(profile.id)}/preview`)
  }
  return ''
}

export function previewDownloadFilename(profile) {
  const name = friendlyVoiceName(profile).replace(/[\\/:*?"<>|]+/g, '').trim() || 'voice'
  return `${name}.wav`
}

export function previewDownloadHref(profile) {
  const url = previewUrlFor(profile)
  if (!url) return ''
  const href = url.includes('?') ? `${url}&download=1` : `${url}?download=1`
  return nativeGatewayOrigin() ? new URL(href, nativeGatewayOrigin()).href : href
}

/**
 * Dedupe by remote voice, drop celeb drafts unless showAll,
 * prefer denoise / favorites in sort order.
 */
export function isVoiceVisible(profile) {
  return Boolean(profile)
}

export function organizeVoiceProfiles(profiles = [], { showAll = false } = {}) {
  const byRemote = new Map()
  for (const profile of profiles) {
    if (!isVoiceVisible(profile)) continue
    if (!showAll && isDraftCelebVoice(profile)) continue
    const key = `${profile.provider || ''}:${profile.remote_voice_id || profile.id}`
    const prev = byRemote.get(key)
    if (!prev || rankVoiceProfile(profile) > rankVoiceProfile(prev)) {
      byRemote.set(key, profile)
    }
  }
  return [...byRemote.values()].sort((a, b) => rankVoiceProfile(b) - rankVoiceProfile(a))
}

/** Business selectors show one ready recommended version per service and name. */
export function recommendedVoiceProfiles(profiles = []) {
  const seen = new Set()
  return organizeVoiceProfiles(profiles).filter(profile => {
    if (!['ready', 'confirmed'].includes(profile.status)) return false
    const label = String(profile.label || '').trim()
    const identity = label ? `name:${friendlyVoiceName(profile)}` : `id:${profile.remote_voice_id || profile.id}`
    const key = `${profile.provider || ''}:${identity}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** User-facing service names; transport IDs belong in configuration details. */
export function voiceServiceLabel(provider) {
  return ({ "local-audiocpp": "本地语音模型", dashscope: "通义语音", "macos-say": "本机朗读", minimax: "海螺语音", fish: "Fish 语音", listenhub: "ListenHub 语音", gemini: "Gemini Audio" })[provider] || "语音服务"
}

export function designModelLabel(model) {
  const raw = String(model || '').trim()
  if (!raw) return ''
  if (raw === 'voice-design-1') return 'Fish Voice Design 1'
  const qwen = raw.match(/^qwen-audio-(\d+(?:\.\d+)?)-tts-(plus|flash|next)$/i)
  if (qwen) {
    const tier = { plus: 'Plus', flash: 'Flash', next: 'Next' }[qwen[2].toLowerCase()]
    return `Qwen Audio ${qwen[1]} ${tier}`
  }
  const speech = raw.match(/^speech-(\d+(?:\.\d+)?)-(hd|turbo)$/i)
  if (speech) {
    const tier = speech[2].toLowerCase() === 'hd' ? 'HD' : 'Turbo'
    return `Speech ${speech[1]} ${tier}`
  }
  const cosy = raw.match(/^cosyvoice-?(v[\d.]+)-(plus|flash)$/i)
  if (cosy) {
    const tier = cosy[2].toLowerCase() === 'plus' ? 'Plus' : 'Flash'
    return `CosyVoice ${cosy[1]} ${tier}`
  }
  return raw.replace(/^cosyvoice-?/i, 'CosyVoice ').replace(/^qwen-audio-/i, 'Qwen Audio ')
}

/** Short chip label once the platform card already names the service. */
export function designModelChipLabel(model) {
  return designModelLabel(model)
    .replace(/^Qwen Audio /, '')
    .replace(/^Speech /, '')
    .replace(/^CosyVoice /, 'Cosy ')
    .replace(/^Fish /, '')
}

/** Always-visible design chrome: service first, model second. */
export function designServiceCaption(provider) {
  if (!provider) return '尚未连接声音设计服务'
  const name = voiceServiceLabel(provider.id)
  const model = designModelLabel(provider.design_model)
  return model ? `${name} · ${model}` : `${name} · CosyVoice`
}

export const VOICE_LIBRARY_ORIGINS = Object.freeze(['all', 'clone', 'design', 'reference'])

/** Design vs clone; unknown / missing source counts as clone. */
export function voiceOrigin(profile) {
  return profile?.source === 'design' ? 'design' : 'clone'
}

export function voiceOriginLabel(profile) {
  return voiceOrigin(profile) === 'design' ? '声音设计' : '声音克隆'
}

export function isRecommendedLibraryVoice(profile) {
  const name = celebNameFromLabel(profile?.label)
  if (name && DEMOTED_CELEB_NAMES.includes(name)) return false
  return Boolean(voiceTrainingFromLabel(profile?.label, profile?.remote_voice_id || profile?.remoteId))
}

export function voiceCardBlurb(profile) {
  const training = voiceTrainingFromLabel(profile?.label, profile?.remote_voice_id || profile?.remoteId)
  if (training?.blurb) return training.blurb
  if (Array.isArray(profile?.styleTags) && profile.styleTags.length) {
    return profile.styleTags.slice(0, 3).join(' · ')
  }
  return voiceOriginLabel(profile)
}

export function voiceAgentBinding(profile) {
  const training = voiceTrainingFromLabel(
    profile?.label,
    profile?.remote_voice_id || profile?.remoteId,
  )
  const personaId = String(profile?.personaId || training?.personaId || '').trim()
  const scopes = Array.isArray(profile?.memoryScopes) && profile.memoryScopes.length
    ? profile.memoryScopes
    : training?.memoryScopes || ['user', 'memory', 'conversation']
  const normalized = new Set(scopes.map(value => String(value || '').trim().toLowerCase()))
  const memory = [
    normalized.has('user') ? '偏好' : '',
    normalized.has('memory') ? '长期记忆' : '',
    normalized.has('conversation') ? '当前对话' : '',
  ].filter(Boolean)
  return {
    personaId: personaId || 'generic',
    skill: personaId && personaId !== 'generic'
      ? `${friendlyVoiceName(profile)} Skill`
      : '通用 Skill',
    memory,
    label: `记忆：${memory.join('、') || '不注入'} · ${personaId && personaId !== 'generic' ? `${friendlyVoiceName(profile)} Skill` : '通用 Skill'}`,
  }
}

export function filterVoicesByOrigin(profiles = [], origin = 'all') {
  if (!origin || origin === 'all' || origin === 'reference') return profiles
  return profiles.filter(profile => voiceOrigin(profile) === origin)
}
