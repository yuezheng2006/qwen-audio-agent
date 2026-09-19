import { resultLabel } from './presentation.js'
import { celebNameFromLabel } from './voice-gallery.js'

const PRODUCT_NAMES = new Set(['聆界', 'lingora'])

export function showConversationSpeaker({ chrome, avatarOpen = false } = {}) {
  return chrome === 'speaking' && !avatarOpen
}

export function speakerTalkVars(level) {
  const talk = Math.max(0, Math.min(1, Number(level) || 0))
  return { '--talk': talk.toFixed(3) }
}

export function conversationSpeakerName(runtime = {}, selectedLabel = '') {
  const raw = String(selectedLabel || runtime?.cascade?.voiceLabel || runtime?.realtimeVoiceLabel || '').trim()
  if (!raw) return ''
  return celebNameFromLabel(raw) || (raw.includes('·') ? raw.split('·')[0].trim() : raw)
}

export function conversationMessageLabel({ role, companion, title, speakerName } = {}) {
  if (role === 'user') return '你'
  if (companion) return resultLabel({ title })
  const name = String(speakerName || '').trim()
  if (!name || PRODUCT_NAMES.has(name.toLowerCase()) || name === '聆界') return '助手'
  return name
}

export function speakerTalksOnMessage({ talking = false, live = false, messageId, lastAssistantId } = {}) {
  return Boolean(talking && (live || (messageId && messageId === lastAssistantId)))
}
