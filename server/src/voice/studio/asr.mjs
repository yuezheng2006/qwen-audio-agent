import { readFile } from 'node:fs/promises'
import { createRecognizer } from '../cascade/adapters/stt.mjs'

function failure(errorCode, userMessage, provider, retryable = false) {
  return {
    status: 'failed',
    error: true,
    error_code: errorCode,
    provider,
    retryable,
    user_message: userMessage,
  }
}

export function asrUnavailable(provider = 'auto') {
  return failure('asr_unavailable', '音频转写暂不可用，当前尚未配置云端 ASR 后端。', provider)
}

export function createAsrService({ backend } = {}) {
  return {
    async transcribe(input = {}) {
      const { provider = 'auto' } = input
      if (!backend?.transcribe) return asrUnavailable(provider)
      return backend.transcribe(input)
    },
  }
}

function wavPcm16(wav, expectedSampleRate) {
  if (
    !Buffer.isBuffer(wav)
    || wav.length < 12
    || wav.toString('ascii', 0, 4) !== 'RIFF'
    || wav.toString('ascii', 8, 12) !== 'WAVE'
  ) throw new TypeError('输入必须是有效 WAV 文件')

  let format = null
  let pcm = null
  for (let offset = 12; offset + 8 <= wav.length;) {
    const name = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    if (start + size > wav.length) throw new TypeError('WAV 音频数据不完整')
    if (name === 'fmt ' && size >= 16) {
      format = {
        codec: wav.readUInt16LE(start),
        channels: wav.readUInt16LE(start + 2),
        sampleRate: wav.readUInt32LE(start + 4),
        bits: wav.readUInt16LE(start + 14),
      }
    }
    if (name === 'data') pcm = wav.subarray(start, start + size)
    offset = start + size + (size % 2)
  }
  if (
    !format
    || format.codec !== 1
    || format.channels !== 1
    || format.bits !== 16
    || format.sampleRate !== expectedSampleRate
    || !pcm?.length
  ) {
    throw new TypeError(`转写需要 ${expectedSampleRate} Hz 单声道 PCM16 WAV 音频`)
  }
  return pcm
}

function sourcePath(source) {
  if (typeof source === 'string') return source.trim()
  if (source?.kind === 'file') return String(source.path || '').trim()
  return ''
}

export function createCascadeAsrService({
  cascadeConfig,
  readFileImpl = readFile,
  createRecognizerImpl = createRecognizer,
} = {}) {
  const provider = String(cascadeConfig?.stt?.provider || '').trim() || 'auto'
  const sampleRate = Number(cascadeConfig?.stt?.sampleRate) || 16_000
  return createAsrService({
    backend: {
      async transcribe({ source, language = 'auto', provider: requested = 'auto' } = {}) {
        const path = sourcePath(source)
        if (!path) return failure('asr_input_invalid', '请提供本机音频文件路径。', provider)
        if (requested && requested !== 'auto' && requested !== provider) {
          return failure('asr_provider_mismatch', `当前转写 Provider 是 ${provider}。`, provider)
        }
        let recognizer
        try {
          const pcm = wavPcm16(await readFileImpl(path), sampleRate)
          const hint = String(language || '').trim()
          const languageHints = !hint || hint === 'auto'
            ? []
            : [hint.toLowerCase().startsWith('zh') ? 'zh' : hint]
          recognizer = createRecognizerImpl(cascadeConfig, { languageHints })
          await recognizer.start()
          recognizer.sendAudio(pcm)
          const text = String(await recognizer.finish() || '').trim()
          if (!text) return failure('asr_empty', '音频已处理，但没有识别到语音文字。', provider)
          return { status: 'ok', text, provider, sample_rate: sampleRate }
        } catch (error) {
          if (error instanceof TypeError) {
            return failure('asr_input_invalid', error.message, provider)
          }
          return failure('asr_failed', `语音转写失败：${error.message}`, provider, true)
        } finally {
          recognizer?.abort?.()
        }
      },
    },
  })
}
