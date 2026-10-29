export const DEFAULT_DICTATION_TERMS = 'SGLang = SG Lang\nMLX = M L X\nQwen = 通义千问\nOllama = 欧拉玛\nLoRA = low ra\nRAG = R A G\nVoiceAgent = voice agent\nSmart Turn = smart turn'

export function parseDictationTerms(value = '') {
  if (typeof value !== 'string' || value.length > 4000) throw new TypeError('词典最多 4000 字符')
  const lines = value.split('\n').map(line => line.trim()).filter(Boolean)
  if (lines.length > 32) throw new TypeError('当前场景最多支持 32 个术语')
  const seen = new Map()
  return lines.map(line => {
    if (line.length > 160) throw new TypeError('每条术语最多 160 字符')
    const [canonical, ...rest] = line.split('=')
    const term = canonical.trim()
    if (!term || term.length > 64) throw new TypeError('标准术语需为 1–64 字符')
    const aliases = [term, ...rest.join('=').split(/[,，]/).map(alias => alias.trim()).filter(Boolean)]
    for (const alias of aliases) {
      if (alias !== term && alias.length < 2) throw new TypeError('别名至少两个字符，避免误替换')
      const key = alias.toLowerCase()
      if (seen.has(key) && seen.get(key) !== term) throw new TypeError(`词典别名冲突：${alias}`)
      seen.set(key, term)
    }
    return { term, aliases }
  })
}

// Keep complete entries: cutting a pronunciation halfway can bias recognition.
// The full dictionary remains available for deterministic spelling correction.
export function dictationAsrContext(terms) {
  const entries = []
  let length = 0
  for (const { term, aliases } of terms) {
    const readings = [...new Set(aliases.filter(alias => alias.toLowerCase() !== term.toLowerCase()))]
    const entry = readings.length ? `${term}（${readings.join('、')}）` : term
    const extra = entry.length + (entries.length ? 1 : 0)
    if (length + extra > 1000) continue
    entries.push(entry)
    length += extra
  }
  return entries.join('；')
}

export function correctDictationTerms(text, terms) {
  const mapping = new Map(terms.flatMap(({ term, aliases }) => aliases.map(alias => [alias.toLowerCase(), term])))
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const alternatives = [...mapping.keys()].sort((a, b) => b.length - a.length).map(alias => `${/^[a-z0-9_]/i.test(alias) ? '(?<![a-z0-9_])' : ''}${escape(alias)}${/[a-z0-9_]$/i.test(alias) ? '(?![a-z0-9_])' : ''}`)
  const changes = []
  if (!alternatives.length) return { text, changes }
  const corrected = text.replace(new RegExp(alternatives.join('|'), 'gi'), match => {
    const replacement = mapping.get(match.toLowerCase())
    if (match !== replacement) changes.push({ from: match, to: replacement })
    return replacement
  })
  return { text: corrected, changes }
}
