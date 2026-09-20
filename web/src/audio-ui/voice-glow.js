/** Voice-reactive bottom glow, after Libraries.dev VoiceBeam (voice-glow). */

export const VOICE_GLOW_LOBE_COUNT = 7
export const VOICE_GLOW_SWEEP_HZ = 1.6

/** Resting ellipses, px — VoiceBeam bloom sizes, kept as a compact centre pool. */
export const VOICE_GLOW_LOBE_LAYOUT = [
  { x: 0, w: 55, h: 86 },
  { x: -36, w: 40, h: 75 },
  { x: 36, w: 40, h: 75 },
  { x: -72, w: 36, h: 60 },
  { x: 72, w: 36, h: 60 },
  { x: -108, w: 31, h: 49 },
  { x: 108, w: 31, h: 49 },
]

export function voiceGlowEnvelope(level, { previous = 0, attack = 0.38, release = 0.14 } = {}) {
  const target = Math.max(0, Math.min(1, Number(level) || 0))
  const current = Math.max(0, Math.min(1, Number(previous) || 0))
  const rate = target > current ? attack : release
  return current + (target - current) * rate
}

export function voiceGlowSweep(time, processing) {
  if (!processing) return 0.5 + Math.sin(Number(time) * 0.45) * 0.12
  return Math.sin(Number(time) * VOICE_GLOW_SWEEP_HZ) * 0.5 + 0.5
}

export function isLightTheme() {
  return typeof document !== 'undefined'
    && document.documentElement.getAttribute('data-theme') === 'light'
}

export function voiceGlowLobes(level, {
  time = 0,
  processing = false,
  count = VOICE_GLOW_LOBE_COUNT,
} = {}) {
  const amount = Math.max(0, Math.min(1, Number(level) || 0))
  const amp = processing ? 0.44 : 0.05 + amount * 0.7
  const sweep = voiceGlowSweep(time, processing)
  const spread = processing ? 0.11 : 0.16
  return Array.from({ length: Math.max(1, count) }, (_, index) => {
    const x = (index + 0.5) / count
    const dist = x - sweep
    const peak = Math.exp(-((dist * dist) / (2 * spread * spread)))
    return {
      x,
      height: amp * peak,
      width: 0.08 + (processing ? 0.05 : amount * 0.05),
    }
  })
}

export function voiceGlowFrame(level, { time = 0, processing = false } = {}) {
  const amount = Math.max(0, Math.min(1, Number(level) || 0))
  const sweep = voiceGlowSweep(time, processing)
  const gather = processing ? 0.32 : 1
  const glow = processing ? 0.82 : 0.42 + amount * 0.52
  const heights = VOICE_GLOW_LOBE_LAYOUT.map((lobe) => {
    const x = 0.5 + (lobe.x * gather) / 240
    const dist = x - sweep
    const peak = Math.exp(-((dist * dist) / (2 * 0.14 * 0.14)))
    return (processing ? 0.92 : 0.62 + amount * 0.58) * (0.45 + 0.55 * peak)
  })
  return { glow, sweep, gather, heights }
}

export function voiceGlowBandPoints(width, height, { sweep = 0.5, level = 0, processing = false } = {}) {
  const host = Number(width) || 1
  const span = Math.min(host, 420)
  const origin = (host - span) / 2
  const cx = origin + span * Math.max(0, Math.min(1, Number(sweep) || 0.5))
  const peak = Number(height) * (processing ? 0.48 : 0.28 + Math.max(0, Math.min(1, Number(level) || 0)) * 0.36)
  const sigma = span * (processing ? 0.1 : 0.16)
  const base = Number(height) - 8
  const count = 48
  return Array.from({ length: count + 1 }, (_, index) => {
    const x = origin + span * index / count
    const y = base - peak * Math.exp(-(((x - cx) * (x - cx)) / (2 * sigma * sigma)))
    return [x, y]
  })
}
