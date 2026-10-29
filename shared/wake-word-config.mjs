export const DEFAULT_WAKE_WORD_PHRASES = '你好千问'
export const DEFAULT_WAKE_WORD_THRESHOLD = 0.25

export function normalizeWakeWordMaxActivePaths(value = 4) {
  const count = Number(value)
  if (!Number.isInteger(count) || count < 1 || count > 32) throw new Error('唤醒候选数需为 1–32 的整数')
  return count
}

// Keep the persisted form readable in both desktop settings and environment files.
export function normalizeWakeWordKeywordThresholds(value = '', phrases = DEFAULT_WAKE_WORD_PHRASES) {
  const allowed = normalizeWakeWordPhrases(phrases).split(',')
  const thresholds = new Map()
  for (const entry of String(value).split(/[,，;；\r\n]+/).map(item => item.trim()).filter(Boolean)) {
    const parts = entry.split('=')
    if (parts.length !== 2 || !parts[1].trim()) throw new Error('单词阈值格式为：你好千问=0.2，多个用逗号分隔')
    const phrase = normalizeWakeWordPhrases(parts[0])
    if (!allowed.includes(phrase)) throw new Error(`请先将“${phrase}”加入自定义唤醒词，或删除它的单词阈值`)
    if (thresholds.has(phrase)) throw new Error(`唤醒词“${phrase}”的阈值重复`)
    thresholds.set(phrase, normalizeWakeWordThreshold(parts[1]))
  }
  return allowed.filter(phrase => thresholds.has(phrase)).map(phrase => `${phrase}=${thresholds.get(phrase)}`).join(',')
}

export function normalizeWakeWordPhrases(value = DEFAULT_WAKE_WORD_PHRASES) {
  const phrases = [...new Set(String(value).normalize('NFC').split(/[,，;；\r\n]+/)
    .map(phrase => phrase.trim().replace(/\s+/g, ' ')).filter(Boolean))]
  if (!phrases.length || phrases.length > 8) throw new Error('请填写 1–8 个唤醒词')
  for (const phrase of phrases) {
    if (phrase.length < 2 || phrase.length > 40 || !/^[\p{Script=Han}A-Za-z '’-]+$/u.test(phrase)) {
      throw new Error('唤醒词需为 2–40 个中文或英文字母；多个词用逗号分隔')
    }
  }
  return phrases.join(',')
}

export function normalizeWakeWordThreshold(value = DEFAULT_WAKE_WORD_THRESHOLD) {
  const threshold = Number(value)
  if (!Number.isFinite(threshold) || threshold < 0.05 || threshold > 0.95) {
    throw new Error('唤醒阈值需在 0.05–0.95 之间')
  }
  return threshold
}
