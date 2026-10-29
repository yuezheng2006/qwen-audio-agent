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
const LATIN_TOKEN = /^[\p{Script=Latin}\p{Nd}'’.+-]+$/u
const SKIP_CHAR = /[\s·•・.．]/u

function significantChars(text) {
  return Array.from(text).filter(char => !SKIP_CHAR.test(char) && !/\p{Extended_Pictographic}/u.test(char))
}

/**
 * One readable mark for a voice without a portrait.
 * CJK uses the first character of the name, so a Latin product prefix
 * does not become the face ("MiniMax 精英青年" → 精).
 * Spaced Latin names use two initials (Bai Yansong → BY).
 */
export function voiceAvatarLabel(name) {
  const text = String(name || '').trim()
  if (!text) return '?'
  const chars = significantChars(text)
  if (!chars.length) return '?'
  const cjk = chars.find(char => CJK_CHAR.test(char))
  if (cjk) return cjk
  const words = text.split(/\s+/).filter(word => LATIN_TOKEN.test(word))
  if (words.length >= 2) {
    return words
      .slice(0, 2)
      .map(word => Array.from(word)[0].toUpperCase())
      .join('')
  }
  const latin = chars.find(char => /[\p{Script=Latin}\p{Nd}]/u.test(char)) || chars[0]
  return String(latin).toUpperCase()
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

/** Name beside the mark. Empty when the mark already is the whole name. */
export function voiceIdentityText(name) {
  const text = String(name || '').trim()
  if (!text) return ''
  if (!showVoiceAvatar(text)) return text
  return voiceAvatarLabel(text) === text ? '' : text
}

/** Stable hash → muted rose / ink / autumn fill. Skips cyan and tech blue. */
export function voiceAvatarTone(name) {
  const text = String(name || '').trim()
  let hash = 0
  for (const char of text) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0
  }
  const hues = [332, 348, 18, 36, 286, 308, 142, 262]
  const hue = hues[hash % hues.length]
  const sat = 24 + (hash % 12)
  const lightFrom = 34 + ((hash >> 3) % 8)
  const lightTo = 22 + ((hash >> 5) % 6)
  return {
    from: `hsl(${hue} ${sat}% ${lightFrom}%)`,
    to: `hsl(${hue} ${Math.max(16, sat - 6)}% ${lightTo}%)`,
  }
}

export function previewProgressRatio(currentTime, duration) {
  const cur = Number(currentTime)
  const dur = Number(duration)
  if (!Number.isFinite(cur) || !Number.isFinite(dur) || dur <= 0) return 0
  return Math.min(1, Math.max(0, cur / dur))
}
