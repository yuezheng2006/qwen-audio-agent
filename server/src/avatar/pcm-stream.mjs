import { createStreamingResampler } from '../../../shared/audio-resampler.mjs'

function encode(samples) {
  const bytes = Buffer.alloc(samples.length * 2)
  for (let index = 0; index < samples.length; index += 1) {
    bytes.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[index]))), index * 2)
  }
  return bytes
}

export class AvatarPcmStream {
  constructor() {
    this.resampler = createStreamingResampler()
    this.sampleRate = null
  }

  append(audio, sampleRate) {
    if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) {
      throw new Error('Unsupported avatar sample rate')
    }
    if (this.sampleRate && this.sampleRate !== sampleRate) {
      throw new Error('Audio format changed during a response')
    }
    this.sampleRate = sampleRate
    if (typeof audio !== 'string' || audio.length > 4 * 1024 * 1024
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(audio)) {
      throw new Error('Invalid avatar PCM')
    }
    const bytes = Buffer.from(audio, 'base64')
    if (!bytes.length || bytes.length % 2) throw new Error('Invalid avatar PCM')
    if (sampleRate === 24000) return bytes
    const samples = new Float32Array(bytes.length / 2)
    for (let index = 0; index < samples.length; index += 1) samples[index] = bytes.readInt16LE(index * 2)
    return encode(this.resampler.process(samples, sampleRate, 24000))
  }

  flush() {
    return encode(this.resampler.flush())
  }
}
