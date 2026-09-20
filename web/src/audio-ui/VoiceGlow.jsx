/**
 * Sound-reactive bottom glow after Libraries.dev Voice
 * (https://libraries.dev/voice): compact colour pool, GPU bloom, 1px stroke, sharp band.
 * Token colours only; saturate/brightness match VoiceBeam's dark/light tuning.
 */
import { useEffect, useId, useRef } from 'react'
import { prefersReducedMotion } from './visualizer.js'
import {
  isLightTheme,
  voiceGlowBandPoints,
  voiceGlowEnvelope,
  voiceGlowFrame,
  VOICE_GLOW_LOBE_LAYOUT,
} from './voice-glow.js'
import './voice-glow.css'

function readCssColor(name, fallback) {
  if (typeof getComputedStyle !== 'function' || !document.documentElement) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

function colorToRgb(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i)
  if (hex) {
    const raw = hex[1]
    return [
      parseInt(raw.slice(0, 2), 16),
      parseInt(raw.slice(2, 4), 16),
      parseInt(raw.slice(4, 6), 16),
    ]
  }
  const rgb = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (rgb) return [Math.round(+rgb[1]), Math.round(+rgb[2]), Math.round(+rgb[3])]
  return null
}

function strokeRgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`
}

export default function VoiceGlow({
  level = 0,
  processing = false,
  active = true,
  className = 'voice-glow',
}) {
  const rootRef = useRef(null)
  const bandRef = useRef(null)
  const levelRef = useRef(level)
  const processingRef = useRef(processing)
  const envelopeRef = useRef(0)
  const reactId = useId().replace(/:/g, '')
  const filterId = `vg-distort-${reactId}`
  levelRef.current = level
  processingRef.current = processing

  useEffect(() => {
    const root = rootRef.current
    const canvas = bandRef.current
    if (!root || !canvas) return undefined
    root.style.setProperty('--vg-warp', `url(#${filterId})`)
    const context = canvas.getContext('2d')
    if (!context) return undefined
    const reduced = prefersReducedMotion()
    let raf = 0
    const paint = (time) => {
      try {
        const width = root.clientWidth || 1
        const height = root.clientHeight || 1
        envelopeRef.current = voiceGlowEnvelope(levelRef.current, { previous: envelopeRef.current })
        const frame = voiceGlowFrame(active ? envelopeRef.current : 0, {
          time: time / 1000,
          processing: processingRef.current,
        })
        root.style.setProperty('--vg-glow', frame.glow.toFixed(3))
        root.style.setProperty('--vg-scale', '1')
        root.style.setProperty('--vg-cx', `${((frame.sweep - 0.5) * 56).toFixed(1)}px`)
        VOICE_GLOW_LOBE_LAYOUT.forEach((lobe, index) => {
          root.style.setProperty(`--vg-x${index}`, `${(lobe.x * frame.gather).toFixed(1)}px`)
          root.style.setProperty(`--vg-l${index}`, frame.heights[index].toFixed(3))
        })
        const offset = root.querySelector('feOffset')
        if (offset && !reduced) {
          offset.setAttribute('dx', (Math.sin(time / 1000 * 0.55) * 0.4).toFixed(3))
          offset.setAttribute('dy', (2.6 + Math.sin(time / 1000 * 0.7) * 1.6).toFixed(3))
        }

        const dpr = Math.min(2, window.devicePixelRatio || 1)
        if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
          canvas.width = Math.round(width * dpr)
          canvas.height = Math.round(height * dpr)
          context.setTransform(dpr, 0, 0, dpr, 0, 0)
        }
        context.clearRect(0, 0, width, height)
        const points = voiceGlowBandPoints(width, height, {
          sweep: frame.sweep,
          level: envelopeRef.current,
          processing: processingRef.current,
        })
        const core = colorToRgb(readCssColor('--color-primary', '#e4e8e5')) || [228, 232, 229]
        const accent = colorToRgb(readCssColor('--color-accent', '#c99aa8')) || [201, 154, 168]
        const voice = colorToRgb(readCssColor('--color-voice-in', '#9bb7a8')) || [155, 183, 168]
        const info = colorToRgb(readCssColor('--color-info', '#8aa4b8')) || [138, 164, 184]
        const light = isLightTheme()
        const alpha = (light ? 0.55 : 0.88) * frame.glow
        const draw = (rgb, ox, oy, widthScale, a) => {
          context.beginPath()
          context.moveTo(points[0][0] + ox, points[0][1] + oy)
          for (let index = 1; index < points.length; index += 1) {
            context.lineTo(points[index][0] + ox, points[index][1] + oy)
          }
          context.strokeStyle = strokeRgba(rgb, a)
          context.lineWidth = Math.max(1.1, 2.2 * widthScale)
          context.lineCap = 'round'
          context.lineJoin = 'round'
          context.stroke()
        }
        context.globalCompositeOperation = 'source-over'
        draw(accent, -1.4, -2.2, 2, alpha * 0.32)
        draw(info, 1.4, -1.6, 1.7, alpha * 0.28)
        draw(voice, 0, 2, 1.4, alpha * 0.36)
        draw(accent, 0, -0.6, 1, alpha * 0.74)
        draw(core, 0, 0, 0.62, alpha)
        context.globalAlpha = 1
      } catch (error) {
        root.dataset.vgError = error instanceof Error ? error.message : 'paint'
      }
      if (!reduced) raf = requestAnimationFrame(paint)
    }
    paint(0)
    if (reduced) return undefined
    return () => cancelAnimationFrame(raf)
  }, [active, filterId])

  return (
    <div
      ref={rootRef}
      className={className}
      aria-hidden="true"
      data-voice-glow="true"
    >
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none' }}>
        <filter id={filterId} x="-10%" y="70%" width="120%" height="40%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.028 0.12" numOctaves="2" seed="7" result="noise" />
          <feOffset in="noise" dx="0" dy="3" result="moved" />
          <feColorMatrix in="moved" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div className="voice-glow-bloom" />
      <div className="voice-glow-inner" />
      <div className="voice-glow-stroke" />
      <canvas ref={bandRef} className="voice-glow-band" />
    </div>
  )
}
