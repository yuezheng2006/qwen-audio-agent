/**
 * Compact 2D orb for the header mic and the 160px call stage.
 * Motion states follow ElevenLabs UI Orb (MIT) without Three.js.
 * Colour field follows the desktop fluid orb: token blobs drift inside a
 * clipped disc. No fake glass highlight — that reads as a toy pearl.
 * Draw on one canvas; an offscreen blit at devicePixelRatio clipped the disc
 * into a crescent on Retina.
 */
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from './visualizer.js'
import { cx } from '../ui/cx.js'

function readCssColor(name, fallback) {
  if (typeof getComputedStyle !== 'function' || !document.documentElement) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

const BLOBS = [
  { token: '--color-accent', fallback: '#c99aa8', phase: 0.2, speed: 0.55, radius: 0.56 },
  { token: '--color-voice-in', fallback: '#9bb7a8', phase: 1.8, speed: 0.42, radius: 0.52 },
  { token: '--color-info', fallback: '#8aa4b8', phase: 3.3, speed: 0.68, radius: 0.48 },
  { token: '--color-ref-ouhe', fallback: '#b5a0c2', phase: 4.7, speed: 0.5, radius: 0.5 },
]

export default function AudioOrb({
  state = 'idle',
  getVolume,
  size = 44,
  className,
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
    const canBlur = typeof context.filter === 'string'
    let raf = 0
    const syncBacking = (box) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const pixel = Math.max(1, Math.round(box * dpr))
      if (canvas.width !== pixel || canvas.height !== pixel) {
        canvas.width = pixel
        canvas.height = pixel
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const draw = (time) => {
      const box = Math.max(1, canvas.clientWidth || size)
      syncBacking(box)
      const light = typeof document !== 'undefined'
        && document.documentElement.getAttribute('data-theme') === 'light'
      const raised = readCssColor('--color-bg-canvas', '#101112')
      const accent = readCssColor('--color-accent', '#c99aa8')
      const voiceOut = readCssColor('--color-voice-out', '#c4a57a')
      const border = readCssColor('--color-border-strong', '#464c50')
      const volume = Math.max(0, Math.min(1, volumeRef.current?.() ?? 0))
      const t = time / 1000
      let pace = 1
      let energy = 0.2 + volume * 0.22
      if (state === 'listening') {
        pace = 1.7
        energy = 0.28 + volume * 0.28
      } else if (state === 'talking') {
        pace = 2.1
        energy = 0.32 + volume * 0.32
      } else if (state === 'thinking') {
        pace = 2.4
        energy = 0.26
      }
      const cx = box / 2
      const cy = box / 2
      const body = box * 0.46
      context.clearRect(0, 0, box, box)

      if (!reduced && canBlur) {
        context.filter = `blur(${Math.max(2, box * 0.03)}px)`
        context.globalAlpha = light ? 0.18 : 0.28
        context.fillStyle = state === 'talking' ? voiceOut : accent
        context.beginPath()
        context.arc(cx, cy, body * 1.08, 0, Math.PI * 2)
        context.fill()
        context.filter = 'none'
      }

      context.save()
      context.beginPath()
      context.arc(cx, cy, body, 0, Math.PI * 2)
      context.clip()
      context.globalAlpha = 1
      context.globalCompositeOperation = 'source-over'
      context.fillStyle = raised
      context.fill()
      context.globalCompositeOperation = 'lighter'

      const blobBlur = Math.max(3, box * 0.055)
      BLOBS.forEach((blob, index) => {
        const color = state === 'talking' && index === 1
          ? voiceOut
          : readCssColor(blob.token, blob.fallback)
        const orbit = body * (0.28 + energy)
        const x = cx + Math.cos(t * blob.speed * pace + blob.phase) * orbit
        const y = cy + Math.sin(t * blob.speed * pace * 0.86 + blob.phase) * orbit * 0.82
        const radius = body * blob.radius * (0.92 + energy)
        if (canBlur) context.filter = `blur(${blobBlur}px) saturate(1.85) brightness(${light ? 1 : 1.08})`
        const fill = context.createRadialGradient(x, y, 0, x, y, radius)
        fill.addColorStop(0, color)
        fill.addColorStop(0.22, color)
        fill.addColorStop(1, 'transparent')
        context.globalAlpha = light ? 0.42 : 0.48
        context.fillStyle = fill
        context.beginPath()
        context.arc(x, y, radius, 0, Math.PI * 2)
        context.fill()
      })
      context.filter = 'none'
      context.globalCompositeOperation = 'source-over'
      context.restore()

      context.globalAlpha = light ? 0.55 : 0.7
      context.strokeStyle = border
      context.lineWidth = Math.max(1, box * 0.01)
      context.beginPath()
      context.arc(cx, cy, body - context.lineWidth * 0.5, 0, Math.PI * 2)
      context.stroke()
      context.globalAlpha = 1
      if (!reduced) raf = requestAnimationFrame(draw)
    }
    draw(0)
    const observer = new ResizeObserver(() => {
      if (reduced) draw(0)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [state, size])

  return (
    <canvas
      ref={canvasRef}
      className={cx('audio-orb', className)}
      width={size}
      height={size}
      aria-hidden="true"
      data-state={state}
    />
  )
}
