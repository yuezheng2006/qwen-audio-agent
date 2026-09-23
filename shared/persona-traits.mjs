/** Extract portable identity/style traits from a Nuwa-style SKILL or VOICE markdown. */

const BUCKETS = Object.freeze({
  identity: /身份|角色|人物|简介/,
  biography: /经历|生平|故事|履历|背景/,
  style: /表达|风格|声音|节奏|句式|DNA|语气/,
  heuristics: /心智|决策|启发式|方法/,
})

function cleanLine(line) {
  return String(line || '')
    .replace(/^[-*•]\s+/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function bucketForHeading(heading) {
  const text = String(heading || '')
  for (const [bucket, pattern] of Object.entries(BUCKETS)) {
    if (pattern.test(text)) return bucket
  }
  return 'extra'
}

export function extractPersonaTraits(markdown, { limit = 8 } = {}) {
  const source = String(markdown || '').replace(/\r\n?/g, '\n').trim()
  const traits = {
    identity: [],
    biography: [],
    style: [],
    heuristics: [],
    extra: [],
  }
  if (!source) return traits
  const chunks = source.split(/^#{1,3}\s+/m)
  for (const chunk of chunks) {
    const trimmed = chunk.trim()
    if (!trimmed) continue
    const newline = trimmed.indexOf('\n')
    const heading = newline < 0 ? trimmed : trimmed.slice(0, newline)
    const body = newline < 0 ? '' : trimmed.slice(newline + 1)
    const bucket = bucketForHeading(heading)
    const lines = body.split('\n').map(cleanLine).filter(line => line && !/^#/.test(line))
    const unique = [...new Set(lines)].slice(0, limit)
    if (!unique.length && heading) unique.push(cleanLine(heading))
    traits[bucket].push(...unique)
  }
  for (const key of Object.keys(traits)) {
    traits[key] = [...new Set(traits[key])].slice(0, limit)
  }
  return traits
}

export function traitsFromSections(traits = {}) {
  return {
    identity: [...(traits.identity || [])],
    biography: [...(traits.biography || [])],
    style: [...(traits.style || [])],
    heuristics: [...(traits.heuristics || [])],
    extra: [...(traits.extra || [])],
  }
}
