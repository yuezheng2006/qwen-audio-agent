/**
 * Compact 2D orb for the header mic. Motion and agent states follow
 * ElevenLabs UI Orb (https://github.com/elevenlabs/ui, MIT) without Three.js:
 * idle / listening / talking / thinking, volume-scaled, token colors only.
 */
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from './visualizer.js'

function readCssColor(name, fallback) {
  if (typeof getComputedStyle !== 'function' || !document.documentElement) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

export default function AudioOrb({
  state = 'idle',
  getVolume,
  size = 44,
  className = 'audio-orb',
}) {
  const canvasRef = useRef(null)
  const volumeRef = useRef(getVolume)
  volumeRef.current = getVolume

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const reduced = prefersReducedMotion()
    const context = canvas.getContext('2d')
    if (!context) return undefined
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = size * dpr
    canvas.height = size * dpr
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    let raf = 0
    const draw = (time) => {
      const accent = readCssColor('--color-accent', '#c99aa8')
      const ouhe = readCssColor('--color-ref-ouhe', '#b5a0c2')
      const volume = Math.max(0, Math.min(1, volumeRef.current?.() ?? 0))
      const t = time / 1000
      let pulse = 0.08
      if (state === 'listening') pulse = 0.12 + Math.sin(t * 3.2) * 0.08 + volume * 0.18
      else if (state === 'talking') pulse = 0.18 + Math.sin(t * 4.8) * 0.1 + volume * 0.22
      else if (state === 'thinking') pulse = 0.1 + Math.sin(t * 0.9) * 0.05
      const radius = (size / 2 - 3) * (reduced ? 1 : 0.88 + pulse)
      context.clearRect(0, 0, size, size)
      const cx = size / 2
      const cy = size / 2
      const glow = context.createRadialGradient(cx, cy, radius * 0.15, cx, cy, radius)
      glow.addColorStop(0, accent)
      glow.addColorStop(0.55, ouhe)
      glow.addColorStop(1, 'transparent')
      context.globalAlpha = state === 'idle' ? 0.55 : 0.92
      context.fillStyle = glow
      context.beginPath()
      context.arc(cx, cy, radius, 0, Math.PI * 2)
      context.fill()
      context.globalAlpha = 1
      context.strokeStyle = accent
      context.lineWidth = 1
      context.beginPath()
      context.arc(cx, cy, radius, 0, Math.PI * 2)
      context.stroke()
      if (!reduced && state !== 'idle') raf = requestAnimationFrame(draw)
    }
    if (reduced) {
      draw(0)
      return undefined
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [state, size])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      width={size}
      height={size}
      aria-hidden="true"
      data-state={state}
    />
  )
}

