/** Live translation catalog: languages, pacing knobs, deterministic source cuts. */

export const LIVE_TRANSLATE_API_VERSION = '1'

const HARD_ENDS = new Set(['。', '！', '？', '!', '?', '.'])
const SOFT_ENDS = new Set(['，', ',', '、', '；', ';', '：', ':'])
const PUNCT = new Set([...HARD_ENDS, ...SOFT_ENDS])
const CJK_CHAR = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
const VERB_FINAL = /^(ja|de|ko|tr|hi)/i
const CJK_LOCALE = /^(zh|ja|ko)/i

export const LIVE_TRANSLATE_LANGUAGES = Object.freeze([
  Object.freeze({ id: 'auto', label: '自动识别', kind: 'source' }),
  Object.freeze({ id: 'zh-CN', label: '中文', kind: 'both' }),
  Object.freeze({ id: 'en', label: '英语', kind: 'both' }),
  Object.freeze({ id: 'ja', label: '日语', kind: 'both' }),
  Object.freeze({ id: 'ko', label: '韩语', kind: 'both' }),
  Object.freeze({ id: 'es', label: '西班牙语', kind: 'both' }),
  Object.freeze({ id: 'fr', label: '法语', kind: 'both' }),
  Object.freeze({ id: 'de', label: '德语', kind: 'both' }),
])

export const LIVE_TRANSLATE_PACING_IDS = Object.freeze(['fast', 'balanced', 'whole'])

export const LIVE_TRANSLATE_ENGINES = Object.freeze([
  Object.freeze({
    id: 'qwen3.8',
    label: 'Qwen3.8',
    model: 'qwen3.8-livetranslate-flash-realtime',
    family: 'native',
  }),
  Object.freeze({
    id: 'qwen3.5',
    label: 'Qwen3.5',
    model: 'qwen3.5-livetranslate-flash-realtime',
    family: 'native',
  }),
  Object.freeze({
    id: 'cascade',
    label: '级联',
    model: 'cascade',
    family: 'cascade',
  }),
])

const ENGINES_BY_ID = new Map(LIVE_TRANSLATE_ENGINES.map(item => [item.id, item]))

const JOURNEY_PHRASES = Object.freeze({
  悟空: 'Wukong',
  孙悟空: 'Sun Wukong',
  八戒: 'Pigsy',
  沙僧: 'Sandy',
  唐僧: 'Tripitaka',
  齐天大圣: 'Great Sage Equal to Heaven',
  西游记: 'Journey to the West',
})

const QWEN_LIVE_TRANSLATE_CASES = 'https://qianwen-res.oss-accelerate.aliyuncs.com/Qwen3.8-LiveTranslate/cases'

export const LIVE_TRANSLATE_SCENARIOS = Object.freeze([
  Object.freeze({
    id: 'speakers',
    label: '说话人归属',
    caption: '多人交替发言时，每句话标出是谁在说，译文尽量保留原声。',
    engine: 'qwen3.8',
    mode: 'one-way',
    listen: 'always',
    output: 'voice',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en',
    clone: 'always',
    phrases: JOURNEY_PHRASES,
    demoTitle: '说话人归属与音色克隆',
    demoVideo: `${QWEN_LIVE_TRANSLATE_CASES}/demo_speaker_clone_v3.mp4`,
  }),
  Object.freeze({
    id: 'bilingual',
    label: '双语同屏',
    caption: '原文和译文成对出现，边听边核对。',
    engine: 'qwen3.8',
    mode: 'one-way',
    listen: 'always',
    output: 'voice',
    sourceLanguage: 'en',
    targetLanguage: 'zh-CN',
    clone: '',
    phrases: Object.freeze({}),
    demoTitle: '双语同步输出',
    demoVideo: `${QWEN_LIVE_TRANSLATE_CASES}/demo_long_context_v3.mp4`,
  }),
  Object.freeze({
    id: 'context',
    label: '术语消歧',
    caption: '用人名和术语热词，把同音词按前文译准。',
    engine: 'qwen3.8',
    mode: 'one-way',
    listen: 'always',
    output: 'voice',
    sourceLanguage: 'zh-CN',
    targetLanguage: 'en',
    clone: '',
    phrases: JOURNEY_PHRASES,
    demoTitle: '上下文与视觉消歧',
    demoVideo: `${QWEN_LIVE_TRANSLATE_CASES}/demo_visual_disambiguation_v3.mp4`,
  }),
])

const SCENARIOS_BY_ID = new Map(LIVE_TRANSLATE_SCENARIOS.map(item => [item.id, item]))

export function resolveLiveTranslateEngine(id) {
  return ENGINES_BY_ID.get(String(id || '').trim()) || ENGINES_BY_ID.get('cascade')
}

export function resolveLiveTranslateScenario(id) {
  return SCENARIOS_BY_ID.get(String(id || '').trim()) || SCENARIOS_BY_ID.get('bilingual')
}

export function speakerCaption(speaker) {
  const raw = String(speaker || '').trim()
  if (!raw) return ''
  if (/^(spk_|speaker[-_]?)/i.test(raw) || /^\d+$/.test(raw)) {
    const n = Number((raw.match(/\d+/) || ['0'])[0])
    return `说话人 ${n + 1}`
  }
  return raw
}

export function isNativeLiveTranslateEngine(id) {
  return resolveLiveTranslateEngine(id).family === 'native'
}

export function liveTranslateLanguageCode(language) {
  const key = String(language || '').trim()
  if (!key || key === 'auto') return ''
  return asrLanguageHints(key)[0] || ''
}

const FAST = Object.freeze({
  id: 'fast',
  position: 0,
  chunkWordsScale: 0.6,
  maxDelayMs: 200,
  minChunkWords: 2,
  speed: 1.15,
  contextPairs: 1,
  chunking: 'live',
})

const WHOLE = Object.freeze({
  id: 'whole',
  position: 1,
  chunkWordsScale: 2,
  maxDelayMs: 900,
  minChunkWords: 5,
  speed: 1,
  contextPairs: 4,
  chunking: 'sentence',
})

function lerp(a, b, t) {
  return a + (b - a) * t
}

export function chunkBaseFor(language) {
  return VERB_FINAL.test(String(language || '')) ? 24 : 8
}

export function resolvePacing(id = 'fast', targetLanguage = 'en') {
  const key = LIVE_TRANSLATE_PACING_IDS.includes(id) ? id : 'fast'
  const position = key === 'fast' ? 0 : key === 'whole' ? 1 : 0.5
  const base = chunkBaseFor(targetLanguage)
  const chunking = position >= 1 ? 'sentence' : 'live'
  return Object.freeze({
    id: key,
    position,
    chunkWords: Math.max(1, Math.round(base * lerp(FAST.chunkWordsScale, WHOLE.chunkWordsScale, position))),
    maxDelayMs: Math.round(lerp(FAST.maxDelayMs, WHOLE.maxDelayMs, position)),
    minChunkWords: Math.max(1, Math.round(lerp(FAST.minChunkWords, WHOLE.minChunkWords, position))),
    speed: Number(lerp(FAST.speed, WHOLE.speed, position).toFixed(2)),
    contextPairs: Math.max(1, Math.round(lerp(FAST.contextPairs, WHOLE.contextPairs, position))),
    chunking,
    chunkBase: base,
  })
}

export function isCjkLocale(language) {
  return CJK_LOCALE.test(String(language || ''))
}

export function countUnits(text, language = 'en') {
  const source = String(text || '')
  if (isCjkLocale(language) || CJK_CHAR.test(source)) {
    return [...source].filter(ch => !/\s/.test(ch) && !PUNCT.has(ch)).length
  }
  const tokens = source.trim().split(/\s+/).filter(Boolean)
  return tokens.length
}

function takeFirstUnits(text, count, language) {
  const source = String(text || '')
  if (count <= 0 || !source) return ''
  if (isCjkLocale(language) || CJK_CHAR.test(source)) {
    let taken = 0
    let end = 0
    const chars = [...source]
    while (end < chars.length && taken < count) {
      const ch = chars[end]
      if (!/\s/.test(ch) && !PUNCT.has(ch)) taken += 1
      end += 1
    }
    while (end < chars.length && PUNCT.has(chars[end])) end += 1
    return chars.slice(0, end).join('')
  }
  const match = source.match(new RegExp(`^\\s*(?:\\S+\\s+){${Math.max(0, count - 1)}}\\S+`))
  return match ? match[0] : source
}

function firstPunctuationCut(text, marks, min, language) {
  const chars = [...String(text || '')]
  for (let i = 0; i < chars.length; i += 1) {
    if (!marks.has(chars[i])) continue
    let end = i + 1
    while (end < chars.length && marks.has(chars[end])) end += 1
    const slice = chars.slice(0, end).join('')
    if (countUnits(slice, language) >= min) return slice
  }
  return ''
}

function endsHard(text) {
  const trimmed = String(text || '').trim()
  return trimmed.length > 0 && HARD_ENDS.has(trimmed.at(-1))
}

export function nextSourceCut(uncommitted, {
  knobs,
  sourceLanguage = 'en',
  endOfTurn = false,
} = {}) {
  const pending = String(uncommitted || '')
  if (!pending.trim()) return ''
  const units = countUnits(pending, sourceLanguage)
  const min = knobs.minChunkWords
  const cap = knobs.chunkWords

  const hard = firstPunctuationCut(pending, HARD_ENDS, min, sourceLanguage)
  if (hard) return hard

  if (knobs.chunking === 'sentence' && !endOfTurn && units < cap) return ''

  const soft = firstPunctuationCut(pending, SOFT_ENDS, min, sourceLanguage)
  if (soft) return soft

  if (units >= cap) return takeFirstUnits(pending, cap, sourceLanguage)
  if (endOfTurn) return pending
  return ''
}

export class SourceChunker {
  constructor({ knobs, sourceLanguage = 'en' } = {}) {
    this.knobs = knobs
    this.sourceLanguage = sourceLanguage
    this.committed = ''
  }

  reset() {
    this.committed = ''
  }

  push(transcript, { endOfTurn = false } = {}) {
    const full = String(transcript || '')
    let pending
    if (this.committed && !full.startsWith(this.committed)) {
      if (!endOfTurn) return []
      this.committed = ''
      pending = full
    } else {
      pending = full.slice(this.committed.length)
    }
    const fragments = []
    while (pending.trim()) {
      const cut = nextSourceCut(pending, {
        knobs: this.knobs,
        sourceLanguage: this.sourceLanguage,
        endOfTurn,
      })
      if (!cut) break
      this.committed += cut
      pending = pending.slice(cut.length)
      const text = cut.trim()
      if (text) fragments.push({ text, final: endsHard(text) || Boolean(endOfTurn && !pending.trim()) })
      if (endOfTurn) continue
      if (this.knobs.chunking === 'sentence') break
    }
    return fragments
  }
}

export function isNoneTranslation(text) {
  return /^(NONE|无|無)$/i.test(String(text || '').trim())
}

export function isGarbageFragment(text) {
  const chars = [...String(text || '')].filter(ch => !/\s/.test(ch) && !PUNCT.has(ch))
  if (chars.length < 3) return false
  const unique = new Set(chars)
  if (unique.size <= 2) return true
  const compact = chars.join('')
  if (/^[啦啊嗯呃哦呀哈呵呜]+[a-z0-9]{0,4}$/i.test(compact)) return true
  const motif = chars.slice(0, 2).join('')
  if (!motif.trim()) return false
  const tiled = motif.repeat(Math.ceil(chars.length / 2)).slice(0, chars.length)
  return chars.join('') === tiled
}

export function asrLanguageHints(language) {
  const key = String(language || 'auto')
  if (!key || key === 'auto') return ['zh', 'en']
  if (key.startsWith('zh')) return ['zh']
  if (key.startsWith('en')) return ['en']
  if (key.startsWith('ja')) return ['ja']
  if (key.startsWith('ko')) return ['ko']
  if (key.startsWith('es')) return ['es']
  if (key.startsWith('fr')) return ['fr']
  if (key.startsWith('de')) return ['de']
  return [key.slice(0, 2)]
}

export function joinSpeech(parts, language) {
  const items = (Array.isArray(parts) ? parts : []).map(item => String(item || '').trim()).filter(Boolean)
  if (!items.length) return ''
  return items.join(isCjkLocale(language) ? '' : ' ')
}

export function sourceLanguages() {
  return LIVE_TRANSLATE_LANGUAGES.filter(item => item.kind === 'source' || item.kind === 'both')
}

export function targetLanguages() {
  return LIVE_TRANSLATE_LANGUAGES.filter(item => item.kind === 'both')
}
