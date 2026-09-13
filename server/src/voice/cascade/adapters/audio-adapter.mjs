import { defineAudioAdapter } from '../../../../../shared/audio-adapter-contract.mjs'

/** Bridge the realtime streaming seam into the product-level audio contract. */
export function createStreamingAudioAdapter({
  id,
  kind = 'tts',
  capabilities = {},
  sampleRate = 24000,
  create,
  check = async () => ({ status: 'unverified', detail: '执行器尚未主动检查' }),
  provenance,
} = {}) {
  if (typeof create !== 'function') throw new TypeError('streaming audio adapter create function is required')
  const operation = kind === 'stt' ? 'transcribe' : kind === 'music' ? 'generate' : 'synthesize'
  return defineAudioAdapter({
    id,
    kind,
    capabilities,
    check,
    provenance,
    [operation]: async ({ text = '', ...options } = {}) => {
      const chunks = []
      const task = create({
        ...options,
        onAudio: chunk => {
          if (chunk != null) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        },
      })
      if (!task || typeof task.start !== 'function' || typeof task.sendText !== 'function' || typeof task.finish !== 'function') {
        throw new TypeError('streaming audio adapter must provide start, sendText and finish')
      }
      let completed = false
      try {
        await task.start()
        if (String(text).trim()) task.sendText(String(text))
        await task.finish(options)
        completed = true
        return {
          audio: Buffer.concat(chunks),
          sampleRate,
          provider: id,
        }
      } finally {
        if (!completed) task.abort?.()
      }
    },
  })
}

/** Bridge a streaming recognizer (start/sendAudio/finish) into transcribe(). */
export function createStreamingTranscriptionAdapter({
  id,
  capabilities = {},
  sampleRate = 16000,
  create,
  check = async () => ({ status: 'unverified', detail: '识别器尚未主动检查' }),
  provenance,
} = {}) {
  if (typeof create !== 'function') throw new TypeError('streaming transcription adapter create function is required')
  return defineAudioAdapter({
    id,
    kind: 'stt',
    capabilities,
    check,
    provenance,
    transcribe: async ({ audio, ...options } = {}) => {
      if (audio == null) throw new TypeError('transcribe requires audio')
      const task = create({
        ...options,
        onPartial: options.onPartial,
      })
      if (!task || typeof task.start !== 'function' || typeof task.sendAudio !== 'function' || typeof task.finish !== 'function') {
        throw new TypeError('streaming transcription adapter must provide start, sendAudio and finish')
      }
      let completed = false
      try {
        await task.start()
        task.sendAudio(Buffer.isBuffer(audio) ? audio : Buffer.from(audio))
        const text = await task.finish(options)
        completed = true
        return { text: String(text || ''), sampleRate, provider: id }
      } finally {
        if (!completed) task.abort?.()
      }
    },
  })
}
