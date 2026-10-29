// Independent stream state shifts encoder chunk boundaries without loading a
// second model. Only enable the extra stream when the device can afford it.
export function createWakeWordStreamDetector(spotter, { dualStream = false } = {}) {
  const offsets = dualStream ? [0, 2560] : [0] // 160 ms at 16 kHz
  let lanes = []
  const reset = () => {
    for (const lane of lanes) lane.stream.free()
    lanes = offsets.map(skip => ({ stream: spotter.createStream(), skip }))
  }
  reset()
  return {
    reset,
    accept(samples, sampleRate = 16000) {
      if (sampleRate !== 16000) throw new Error('唤醒检测需要 16000 Hz 音频')
      for (const lane of lanes) {
        const skip = Math.min(lane.skip, samples.length)
        lane.skip -= skip
        if (skip < samples.length) lane.stream.acceptWaveform(sampleRate, samples.subarray(skip))
      }
      for (const lane of lanes) {
        while (spotter.isReady(lane.stream)) {
          spotter.decode(lane.stream)
          if (spotter.getResult(lane.stream).keyword) {
            // Clear every lane: one phrase must not trigger once per stream.
            // Fresh feature state also prevents old audio crossing a pause.
            reset()
            return true
          }
        }
      }
      return false
    },
  }
}
