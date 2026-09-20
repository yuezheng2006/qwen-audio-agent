import { useEffect, useRef, useState } from 'react'
import { Icon } from './ui/icons.jsx'

let stopActivePreview = null

// Uploaded samples stay in this WebView; no upload is needed just to audition them.
export default function NativeSamplePreview({ blob, src, open, label = '当前样本', compact = false }) {
  const active = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const stop = () => {
    const current = active.current
    active.current = null
    if (current && stopActivePreview === current.stop) stopActivePreview = null
    if (current) {
      if (current.source) { current.source.onended = null; try { current.source.stop() } catch { /* already stopped */ } }
      void current.context.close().catch(() => {})
    }
    setPlaying(false)
  }
  useEffect(() => { if (!open) stop(); return stop }, [blob, src, open])
  const play = async () => {
    stopActivePreview?.()
    stop(); setError('')
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) { setError('当前客户端不支持音频播放。'); return }
    const current = { context: new Context(), source: null }
    current.stop = stop
    stopActivePreview = stop
    active.current = current
    setPlaying(true)
    try {
      await current.context.resume()
      const sample = blob || await fetch(src).then(response => { if (!response.ok) throw new Error('音频读取失败'); return response.blob() })
      if (active.current !== current) return
      const decoded = await current.context.decodeAudioData(await sample.arrayBuffer())
      if (active.current !== current) return
      current.source = current.context.createBufferSource()
      current.source.buffer = decoded
      current.source.connect(current.context.destination)
      current.source.onended = () => { if (active.current === current) stop() }
      current.source.start()
    } catch (reason) {
      if (active.current !== current) return
      stop(); setError(`无法播放音频：${reason.message || '请重新选择音频'}`)
    }
  }
  const name = playing ? `停止试听${label === '当前样本' ? '样本' : label}` : `试听${label}`
  return (
    <div className={compact ? 'native-sample-preview is-compact' : undefined}>
      <button type="button" aria-label={name} title={name} onClick={playing ? stop : play}>
        {compact ? <Icon name={playing ? 'x' : 'play'} size={20} /> : name}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
