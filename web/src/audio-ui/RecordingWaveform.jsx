import { useEffect, useState } from 'react'
import Waveform from './Waveform.jsx'

// Observe the existing recording stream without routing microphone audio to speakers.
export default function RecordingWaveform({ stream }) {
  const [levels, setLevels] = useState(() => Array(64).fill(0))
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context || !stream) { setUnavailable(true); return undefined }
    let context, source, timer, cancelled = false
    setUnavailable(false)
    setLevels(Array(64).fill(0))
    try {
      context = new Context()
      source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 2048
      source.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      void context.resume().then(() => {
        if (cancelled) return
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(samples)
          const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)
          setLevels(previous => [...previous.slice(1), Math.min(1, rms * 6)])
        }, 80)
      }).catch(() => { if (!cancelled) setUnavailable(true) })
    } catch { setUnavailable(true) }
    return () => {
      cancelled = true
      clearInterval(timer)
      source?.disconnect()
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }
  }, [stream])
  return unavailable
    ? <p role="status">实时波形暂不可用，录音仍在继续。</p>
    : <Waveform data={levels} height={72} barWidth={4} barGap={5} label="麦克风实时音量波形" className="audio-waveform clone-live-waveform" />
}
