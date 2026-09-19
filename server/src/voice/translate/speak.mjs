import { createSynthesizer as defaultCreateSynthesizer } from '../cascade/adapters/tts.mjs'
import { pcm16ToWav } from '../studio/preview.mjs'

export async function speakTranslation({
  text,
  cascadeConfig,
  createSynthesizer = defaultCreateSynthesizer,
} = {}) {
  const spoken = String(text || '').trim()
  if (!spoken) {
    const error = new Error('没有可朗读的译文')
    error.status = 400
    error.code = 'text_required'
    throw error
  }
  const chunks = []
  const sampleRate = Number(cascadeConfig?.tts?.sampleRate) || 24000
  const synthesizer = createSynthesizer(cascadeConfig, {
    onAudio(buffer) {
      chunks.push(Buffer.from(buffer))
    },
  })
  await synthesizer.start()
  synthesizer.sendText(spoken)
  await synthesizer.finish()
  if (!chunks.length) {
    const error = new Error('朗读没有返回音频')
    error.status = 502
    error.code = 'speak_empty'
    throw error
  }
  return pcm16ToWav(Buffer.concat(chunks), sampleRate)
}
