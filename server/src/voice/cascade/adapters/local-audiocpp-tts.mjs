function clean(value) {
  return String(value || '').trim()
}

export function pcm16FromWav(buffer) {
  const wav = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || [])
  if (
    wav.length < 44
    || wav.toString('ascii', 0, 4) !== 'RIFF'
    || wav.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('本地语音引擎返回了无效 WAV。')
  }
  let offset = 12
  let format = null
  let audio = null
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    const end = start + size
    if (end > wav.length) throw new Error('本地语音引擎返回的 WAV 不完整。')
    if (id === 'fmt ' && size >= 16) {
      format = {
        codec: wav.readUInt16LE(start),
        channels: wav.readUInt16LE(start + 2),
        sampleRate: wav.readUInt32LE(start + 4),
        bits: wav.readUInt16LE(start + 14),
      }
    } else if (id === 'data') {
      audio = wav.subarray(start, end)
    }
    offset = end + (size % 2)
  }
  if (
    !format
    || format.codec !== 1
    || format.channels !== 1
    || format.bits !== 16
    || !audio?.length
  ) {
    throw new Error('本地语音引擎 WAV 必须是单声道 PCM16。')
  }
  return audio
}

export class LocalAudioCppSynthesizer {
  constructor(cascadeConfig = {}, { onAudio } = {}) {
    this.tts = cascadeConfig.tts || {}
    this.runtime = cascadeConfig.localModelRuntime
    this.onAudio = onAudio
    this.pending = []
    this.controller = null
    this.aborted = false
  }

  async start() {
    if (!this.runtime || typeof this.runtime.synthesize !== 'function') {
      const error = new Error('本地语音模型运行时未启用。')
      error.code = 'local_model_runtime_unavailable'
      throw error
    }
  }

  sendText(text) {
    const value = clean(text)
    if (!this.aborted && value) this.pending.push(value)
  }

  async finish() {
    if (this.aborted) return
    const text = this.pending.splice(0).join('')
    if (!text) return
    this.controller = new AbortController()
    const input = {
      modelId: clean(this.tts.model),
      text,
      ...(clean(this.tts.speaker || this.tts.voice)
        ? { speaker: clean(this.tts.speaker || this.tts.voice) }
        : {}),
      ...(clean(this.tts.referenceAudio || this.tts.refAudio)
        ? { referenceAudio: clean(this.tts.referenceAudio || this.tts.refAudio) }
        : {}),
      ...(clean(this.tts.referenceText || this.tts.refText)
        ? { referenceText: clean(this.tts.referenceText || this.tts.refText) }
        : {}),
      ...(clean(this.tts.instruction)
        ? { instruction: clean(this.tts.instruction) }
        : {}),
    }
    try {
      const result = await this.runtime.synthesize(input, {
        signal: this.controller.signal,
      })
      if (this.aborted) return
      const audio = Buffer.isBuffer(result) ? result : result?.audio
      this.onAudio?.(pcm16FromWav(audio))
    } finally {
      this.controller = null
    }
  }

  abort() {
    this.aborted = true
    this.pending = []
    this.controller?.abort(new Error('本地语音生成已取消。'))
  }
}

export function createLocalAudioCppSynthesizer(cascadeConfig, handlers) {
  return new LocalAudioCppSynthesizer(cascadeConfig, handlers)
}

