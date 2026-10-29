import { useEffect, useRef } from 'react'
import {
  createPcmFrameQueue,
  createSpectrumRenderer,
  floatSamplesToPcm16,
} from '../../examples/digital-human/providers/mock/spectrum.mjs'

const FRAME_MS = 40

function paint(canvas, levels) {
  const context = canvas.getContext('2d')
  const { width, height } = canvas
  context.fillStyle = '#101218'
  context.fillRect(0, 0, width, height)
  const bars = levels.length
  const margin = Math.max(8, Math.round(height * 0.08))
  const slot = width / bars
  const barWidth = Math.max(2, Math.floor(slot * 0.72))
  for (let bar = 0; bar < bars; bar++) {
    const level = levels[bar] < 0 ? 0 : levels[bar] > 1 ? 1 : levels[bar]
    const barHeight = Math.max(level > 0 ? 2 : 0, Math.round(level * (height - margin * 2)))
    if (barHeight <= 0) continue
    const hue = (0.02 + (bar / Math.max(1, bars - 1)) * 0.62) * 360
    const x = Math.floor(bar * slot + (slot - barWidth) / 2)
    const y = height - margin - barHeight
    context.fillStyle = `hsl(${hue.toFixed(1)} 85% 58%)`
    context.fillRect(x, y, barWidth, barHeight)
  }
}

/** Upstream mock renderer cadence: one 40 ms frame of the 24 kHz reply. */
export default function MockDigitalHumanStage({ subscribeOutputPcm }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !subscribeOutputPcm) return undefined
    const renderer = createSpectrumRenderer({ sampleRate: 24000 })
    const queue = createPcmFrameQueue()
    const clear = () => {
      queue.reset()
      renderer.reset()
      paint(canvas, new Float32Array(renderer.bars))
    }
    const drain = () => {
      const frame = queue.takeFrame()
      if (!frame) return
      renderer.push(frame)
      paint(canvas, renderer.levels())
    }
    paint(canvas, new Float32Array(renderer.bars))
    const timer = setInterval(drain, FRAME_MS)
    const unsubscribe = subscribeOutputPcm(samples => {
      if (!(samples instanceof Float32Array) || samples.length === 0) {
        clear()
        return
      }
      queue.push(floatSamplesToPcm16(samples))
    })
    return () => {
      clearInterval(timer)
      unsubscribe()
    }
  }, [subscribeOutputPcm])

  return (
    <figure className="mock-digital-human" aria-label="Mock 数字人">
      <canvas ref={canvasRef} width={256} height={256} />
      <figcaption>上游 Mock 频谱 · 40 ms / 24 kHz</figcaption>
    </figure>
  )
}
