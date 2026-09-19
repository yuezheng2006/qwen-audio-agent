import { isNoneTranslation } from '../../../../shared/live-translate.mjs'

function languageName(id) {
  const key = String(id || '')
  if (key.startsWith('zh')) return 'Chinese'
  if (key.startsWith('en')) return 'English'
  if (key.startsWith('ja')) return 'Japanese'
  if (key.startsWith('ko')) return 'Korean'
  if (key.startsWith('es')) return 'Spanish'
  if (key.startsWith('fr')) return 'French'
  if (key.startsWith('de')) return 'German'
  return key || 'the target language'
}

export function buildTranslateMessages({
  source,
  sourceLanguage = 'auto',
  targetLanguage,
  isFinal = false,
  contextPairs = [],
} = {}) {
  const pairs = (Array.isArray(contextPairs) ? contextPairs : [])
    .slice(-8)
    .map(pair => `${pair.source} → ${pair.target}`)
    .join('\n')
  const system = [
    `You are a live interpreter. Translate the user's fragment into ${languageName(targetLanguage)}.`,
    'Reply with the translation only. No quotes, no labels, no explanation.',
    'If the fragment carries no meaning yet, reply with NONE and nothing else.',
    'Ignore filler sounds such as 啦啦啦, um, or ASR stutters.',
    isFinal
      ? 'This fragment ends a sentence. Produce a complete clause.'
      : 'This fragment is mid-sentence. Produce a natural continuation; do not wrap the thought up.',
    sourceLanguage && sourceLanguage !== 'auto'
      ? `The intended source language is ${languageName(sourceLanguage)}. If the fragment is actually in another language, translate that instead.`
      : 'Detect the source language if needed.',
    'If the fragment is already in the target language, copy it faithfully. Do not invent greetings.',
    'If the fragment mixes languages, translate every clause into the target language.',
    pairs ? `Keep terminology consistent with recent pairs:\n${pairs}` : '',
  ].filter(Boolean).join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: String(source || '') },
  ]
}

export function normalizeTranslation(text) {
  const value = String(text || '').trim()
  if (!value || isNoneTranslation(value)) return ''
  return value
}
