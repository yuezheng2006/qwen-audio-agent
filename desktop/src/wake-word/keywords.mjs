import { pinyin } from 'pinyin-pro'
import { normalizeWakeWordPhrases, normalizeWakeWordKeywordThresholds } from '../../../shared/wake-word-config.mjs'

// This model uses phone+ppinyin. Chinese is converted locally; English phones
// come from the model's own lexicon. Validate against its actual token inventory.
export function compileWakeWordKeywords(phrases, { tokens, lexicon = '', keywordThresholds = '' }) {
  const thresholds = new Map(normalizeWakeWordKeywordThresholds(keywordThresholds, phrases)
    .split(',').filter(Boolean).map(entry => entry.split('=')))
  const vocabulary = new Set(tokens.split(/\r?\n/).filter(Boolean).map(line => line.trim().split(/\s+/)[0]))
  const words = new Map()
  for (const line of lexicon.split(/\r?\n/)) {
    const [word, ...phones] = line.trim().split(/\s+/)
    if (word && phones.length && !words.has(word.toUpperCase())) words.set(word.toUpperCase(), phones)
  }
  return normalizeWakeWordPhrases(phrases).split(',').map(phrase => {
    const encoded = []
    for (const run of phrase.match(/[\p{Script=Han}]+|[A-Za-z]+(?:['’-][A-Za-z]+)*/gu) || []) {
      if (/^\p{Script=Han}/u.test(run)) {
        for (const syllable of pinyin(run, { type: 'array', toneSandhi: false })) {
          const match = /^(zh|ch|sh|[bpmfdtnlgkhjqxzcsrwy])(.+)$/u.exec(syllable)
          encoded.push(...(match ? [match[1], match[2]] : [syllable]))
        }
      } else {
        const phones = words.get(run.replaceAll('’', "'").toUpperCase())
        if (!phones) throw new Error(`唤醒词英文词典未收录：${run}，请换用常见词`)
        encoded.push(...phones)
      }
    }
    const unknown = encoded.filter(token => !vocabulary.has(token))
    if (!encoded.length || unknown.length) throw new Error(`唤醒词“${phrase}”的读音不在模型词表中：${unknown.join(' ')}`)
    const threshold = thresholds.has(phrase) ? ` #${thresholds.get(phrase)}` : ''
    return `${encoded.join(' ')}${threshold} @${phrase.replaceAll(' ', '_')}`
  }).join('\n') + '\n'
}
