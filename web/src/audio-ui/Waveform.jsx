/**
 * Static / playback waveform adapted from ElevenLabs UI Waveform
 * (https://github.com/elevenlabs/ui/blob/main/apps/www/registry/elevenlabs-ui/ui/waveform.tsx, MIT).
 * Canvas bars, edge fade, token color via currentColor.
 */
import { useEffect, useRef } from 'react'
import { barDisplayLevel, prefersReducedMotion } from './visualizer.js'

export default function Waveform({
  data = [],
  active = false,
  barWidth = 3,
  barGap = 2,
  height = 36,
  className = 'audio-waveform',
  label = '音频波形',
}) {
  const canvasRef = useRef(null)
  const containerRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return undefined
    const render = () => {
      const rect = container.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
      canvas.style.width = `${rect.width}px`
      canvas.style.height = `${rect.height}px`
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, rect.width, rect.height)
      const color = getComputedStyle(canvas).color || '#c99aa8'
      const step = barWidth + barGap
      const barCount = Math.max(8, Math.floor(rect.width / step))
      const centerY = rect.height / 2
      const reduced = prefersReducedMotion()
      if (!data.length && !active) {
        ctx.globalAlpha = 0.28
        ctx.fillStyle = color
        const lineHeight = 2
        ctx.beginPath()
        if (typeof ctx.roundRect === 'function') ctx.roundRect(0, centerY - lineHeight / 2, rect.width, lineHeight, 1)
        else ctx.rect(0, centerY - lineHeight / 2, rect.width, lineHeight)
        ctx.fill()
        ctx.globalAlpha = 1
        return
      }
      for (let index = 0; index < barCount; index += 1) {
        const source = data.length
          ? data[Math.min(data.length - 1, Math.floor((index / barCount) * data.length))]
          : 0
        const level = barDisplayLevel(source, { active: active && !reduced })
        const barHeight = Math.max(4, level * rect.height * 0.86)
        const x = index * step
        const y = centerY - barHeight / 2
        ctx.globalAlpha = 0.42 + level * 0.58
        ctx.fillStyle = color
        const radius = Math.min(2, barWidth / 2)
        ctx.beginPath()
        if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, barWidth, barHeight, radius)
        else ctx.rect(x, y, barWidth, barHeight)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }
    render()
    const observer = new ResizeObserver(render)
    observer.observe(container)
    return () => observer.disconnect()
  }, [data, active, barWidth, barGap, height])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      role="img"
      aria-label={label}
      data-active={active}
    >
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  )
}
