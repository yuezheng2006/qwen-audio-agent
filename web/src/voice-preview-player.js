/** Format seconds as m:ss (Voicebox-style compact clock). */
export function formatPreviewTime(seconds) {
  const value = Number(seconds)
  if (!Number.isFinite(value) || value < 0) return '0:00'
  const total = Math.floor(value)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

const CJK_CHAR = /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u
const LATIN_TOKEN = /^[\p{Script=Latin}\p{Nd}'’.+\-]+$/u
const SKIP_CHAR = /[\s·•・.．]/u

function significantChars(text) {
  return Array.from(text).filter(char => !SKIP_CHAR.test(char) && !/\p{Extended_Pictographic}/u.test(char))
}

/**
 * Avatar letter-mark from a display name.
 * CJK: 1 → 1, 2 → 2, 3 → all 3 (刘震云, 罗永浩, 白岩松 — never a 2-char slice).
 * 4+ CJK → first 3. Latin spaced names: word initials (Bai Yansong → BY).
 */
export function voiceAvatarLabel(name) {
  const text = String(name || '').trim()
  if (!text) return '?'
  const words = text.split(/\s+/).filter(Boolean)
  const hasCjk = CJK_CHAR.test(text)
  if (!hasCjk && words.length >= 2 && words.every(word => LATIN_TOKEN.test(word))) {
    return words
      .slice(0, 2)
      .map(word => Array.from(word)[0].toUpperCase())
      .join('')
  }
  const chars = significantChars(text)
  if (!chars.length) return '?'
  if (hasCjk) return chars.slice(0, 3).join('')
  if (chars.length <= 2) return chars.join('')
  return chars[0].toUpperCase()
}

const PLACEHOLDER_NAMES = new Set([
  '尚未获取音色',
  '由实时引擎管理',
  '自定义音色',
  '尚未设置',
  '未命名音色',
])

export function voiceAvatarMark(name) {
  const label = voiceAvatarLabel(name)
  return { label, len: Array.from(label).length }
}

export function showVoiceAvatar(name) {
  const text = String(name || '').trim()
  return Boolean(text) && !PLACEHOLDER_NAMES.has(text)
}

/** Text beside a 3-char avatar; empty when the avatar already is the name. */
export function voiceIdentityText(name) {
  const text = String(name || '').trim()
  if (!text) return ''
  if (!showVoiceAvatar(text)) return text
  return voiceAvatarLabel(text) === text ? '' : text
}

/** Stable hash → low-sat HSL pair for avatar gradients (purple/indigo/slate band). */
export function voiceAvatarTone(name) {
  const text = String(name || '').trim()
  let hash = 0
  for (const char of text) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0
  }
  // Hue band ~210–290 (indigo → violet); keep sat/light muted for dark UI
  const hue = 210 + (hash % 81)
  const sat = 28 + (hash % 18)
  const lightFrom = 28 + ((hash >> 3) % 8)
  const lightTo = 16 + ((hash >> 5) % 6)
  return {
    from: `hsl(${hue} ${sat}% ${lightFrom}%)`,
    to: `hsl(${hue + 12} ${Math.max(18, sat - 8)}% ${lightTo}%)`,
  }
}

export function previewProgressRatio(currentTime, duration) {
  const cur = Number(currentTime)
  const dur = Number(duration)
  if (!Number.isFinite(cur) || !Number.isFinite(dur) || dur <= 0) return 0
  return Math.min(1, Math.max(0, cur / dur))
}
