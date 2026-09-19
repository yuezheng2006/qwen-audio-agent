/**
 * Long-form chapter TTS: sentence/paragraph chunks → per-chunk speak → one WAV.
 * Keeps the injected speakScript seam so tests and adapters stay interchangeable.
 */

import { chunkTextForSpeech } from './chunk-text.mjs'
import { concatChapterWavs } from './chapter-audio.mjs'

export const DEFAULT_MAX_CHARS = 360

export async function speakLongform({
  text,
  speakScript,
  cascadeConfig,
  maxChars = DEFAULT_MAX_CHARS,
} = {}) {
  if (typeof speakScript !== 'function') throw new Error('speakScript is required')
  const chunks = chunkTextForSpeech(text, { maxChars, minChars: 40 })
  if (!chunks.length) throw new Error('朗读文本为空')
  const parts = []
  for (const chunk of chunks) {
    const audio = await speakScript({ text: chunk, cascadeConfig })
    if (!audio?.wav?.length) throw new Error('TTS 未返回音频')
    parts.push(audio.wav)
  }
  const wav = parts.length === 1 ? Buffer.from(parts[0]) : concatChapterWavs(parts)
  return { wav, chunks: chunks.length }
}
