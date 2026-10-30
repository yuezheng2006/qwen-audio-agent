/**
 * Compact waveform player adapted from ElevenLabs UI AudioPlayer
 * (play / pause, time, waveform). MIT. Native clients decode via AudioContext.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { isNativeClient } from '../desktop-bridge.js'
import { Icon } from '../ui/icons.jsx'
import { formatPreviewTime } from '../voice-preview-player.js'
import { barLevelsFromSamples } from './visualizer.js'
import Waveform from './Waveform.jsx'

let stopActivePlayer = null

export default function WaveformPlayer({
  src,
  blob,
  open = true,
  label = '音频',
  playLabel = '播放',
  stopLabel = '暂停',
  ariaLabel,
  autoPlay = false,
  className = '',
  height = 28,
  barWidth = 3,
  barGap = 2,
}) {
  const audioRef = useRef(null)
  const nativeRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [levels, setLevels] = useState([])
  const [error, setError] = useState('')

  const stop = useCallback(() => {
    const native = nativeRef.current
    nativeRef.current = null
    if (native && stopActivePlayer === native.stop) stopActivePlayer = null
    if (native) {
      if (native.source) {
        native.source.onended = null
        try { native.source.stop() } catch { /* already stopped */ }
      }
      void native.context.close().catch(() => {})
    }
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.currentTime = 0
    }
    setPlaying(false)
    setCurrentTime(0)
    setLevels([])
  }, [])

  useEffect(() => {
    if (!open) stop()
    return stop
  }, [blob, src, open, stop])

  useEffect(() => {
    if (!autoPlay || !src || blob || isNativeClient()) return undefined
    const audio = audioRef.current
    if (!audio) return undefined
    const play = () => { void audio.play().then(() => setPlaying(true)).catch(() => {}) }
    if (audio.readyState >= 2) play()
    else audio.addEventListener('canplay', play, { once: true })
    return () => audio.removeEventListener('canplay', play)
  }, [autoPlay, src, blob])

  const tickFromAnalyser = (analyser, running) => {
    const buffer = new Uint8Array(analyser.frequencyBinCount)
    const loop = () => {
      if (!running.current) return
      analyser.getByteTimeDomainData(buffer)
      const samples = new Float32Array(buffer.length)
      for (let index = 0; index < buffer.length; index += 1) samples[index] = (buffer[index] - 128) / 128
      setLevels(barLevelsFromSamples(samples, 36))
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }

  const playNative = async () => {
    stopActivePlayer?.()
    stop()
    setError('')
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) {
      setError('当前客户端不支持音频播放。')
      return
    }
    const current = { context: new Context(), source: null, analyser: null }
    current.stop = stop
    stopActivePlayer = stop
    nativeRef.current = current
    setPlaying(true)
    try {
      await current.context.resume()
      const sample = blob || await fetch(src).then(response => {
        if (!response.ok) throw new Error('音频读取失败')
        return response.blob()
      })
      if (nativeRef.current !== current) return
      const decoded = await current.context.decodeAudioData(await sample.arrayBuffer())
      if (nativeRef.current !== current) return
      current.source = current.context.createBufferSource()
      current.analyser = current.context.createAnalyser()
      current.analyser.fftSize = 256
      current.source.buffer = decoded
      current.source.connect(current.analyser)
      current.analyser.connect(current.context.destination)
      setDuration(decoded.duration)
      current.source.onended = () => { if (nativeRef.current === current) stop() }
      current.source.start()
      const running = { current: true }
      const started = current.context.currentTime
      const clock = setInterval(() => {
        if (nativeRef.current !== current) {
          clearInterval(clock)
          running.current = false
          return
        }
        setCurrentTime(Math.min(decoded.duration, current.context.currentTime - started))
      }, 80)
      current.source.onended = () => {
        clearInterval(clock)
        running.current = false
        if (nativeRef.current === current) stop()
      }
      tickFromAnalyser(current.analyser, running)
    } catch (reason) {
      if (nativeRef.current !== current) return
      stop()
      setError(`无法播放音频：${reason.message || '请重新选择音频'}`)
    }
  }

  const playElement = async () => {
    const audio = audioRef.current
    if (!audio) return
    setError('')
    try {
      await audio.play()
      setPlaying(true)
    } catch (reason) {
      setPlaying(false)
      setError(`无法播放音频：${reason.message || '请重试'}`)
    }
  }

  const toggle = () => {
    if (playing) {
      stop()
      return
    }
    if (isNativeClient() || blob) void playNative()
    else void playElement()
  }

  const onTime = event => {
    setCurrentTime(audioRef.current?.currentTime || 0)
    const media = event.currentTarget
    if (!window.AudioContext) {
      setLevels(Array.from({ length: 36 }, (_, index) => 0.2 + ((index + Math.floor(media.currentTime * 8)) % 5) * 0.08))
    }
  }

  return (
    <div className={className ? `audio-waveform-player ${className}` : 'audio-waveform-player'}>
      {src && !blob && !isNativeClient() && (
        <audio
          ref={audioRef}
          src={src}
          preload="none"
          aria-label={ariaLabel || `${label}试听`}
          onTimeUpdate={onTime}
          onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
          onEnded={stop}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
      )}
      <button
        type="button"
        className="audio-ui-play"
        aria-pressed={playing}
        aria-label={playing ? `${stopLabel}${label}` : `${playLabel}${label}`}
        title={playing ? `${stopLabel}${label}` : `${playLabel}${label}`}
        onClick={toggle}
      >
        <Icon name={playing ? 'pause' : 'play'} size={14} />
      </button>
      <Waveform data={levels} active={playing} height={height} barWidth={barWidth} barGap={barGap} label={playing ? `${label}波形` : `${label}静止波形`} />
      <span className="audio-waveform-time">{formatPreviewTime(currentTime)} / {formatPreviewTime(duration)}</span>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
