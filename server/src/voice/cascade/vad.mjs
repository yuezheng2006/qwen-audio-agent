import { pcm16DurationMs, pcm16Rms } from './pcm.mjs'

// Energy-based VAD over PCM16 input frames. Emits speech boundaries the
// cascade session translates into Realtime input_audio_buffer events.
//
// Hysteresis keeps whispered syllables from looking like silence, and a
// longer hangover waits through Chinese mid-sentence pauses. maxSpeechMs
// still guards against endless monologues.
export class EnergyVad {
  constructor({
    sampleRate = 16000,
    // Whisper-capable near-field start; hang is lower so quiet tails stay in-turn.
    threshold = 0.012,
    hangThreshold = 0,
    minSpeechMs = 180,
    silenceMs = 1100,
    maxSpeechMs = 12000,
    onSpeechStart,
    onSpeechEnd,
  } = {}) {
    this.sampleRate = sampleRate
    this.threshold = threshold
    this.hangThreshold = hangThreshold > 0 ? hangThreshold : threshold * 0.45
    this.minSpeechMs = minSpeechMs
    this.silenceMs = silenceMs
    this.maxSpeechMs = maxSpeechMs
    this.onSpeechStart = onSpeechStart
    this.onSpeechEnd = onSpeechEnd
    this.reset()
  }

  reset() {
    this.speaking = false
    this.voicedMs = 0
    this.silentMs = 0
    this.speechMs = 0
  }

  push(buffer) {
    const frameMs = pcm16DurationMs(buffer, this.sampleRate)
    const rms = pcm16Rms(buffer)
    const voiced = rms >= (this.speaking ? this.hangThreshold : this.threshold)
    if (!this.speaking) {
      if (voiced) {
        this.voicedMs += frameMs
        if (this.voicedMs >= this.minSpeechMs) {
          this.speaking = true
          this.speechMs = this.voicedMs
          this.silentMs = 0
          this.onSpeechStart?.()
        }
      } else {
        this.voicedMs = 0
      }
      return
    }
    this.speechMs += frameMs
    if (voiced) this.silentMs = 0
    else this.silentMs += frameMs
    if (this.silentMs >= this.silenceMs) {
      this.finishSpeech('silence')
      return
    }
    if (this.maxSpeechMs > 0 && this.speechMs >= this.maxSpeechMs) {
      this.finishSpeech('max_duration')
    }
  }

  finishSpeech(reason) {
    if (!this.speaking) return
    this.reset()
    this.onSpeechEnd?.(reason)
  }
}
