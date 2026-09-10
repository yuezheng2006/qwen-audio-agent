/**
 * Bar visualizer adapted from ElevenLabs UI BarVisualizer
 * (https://github.com/elevenlabs/ui/blob/main/apps/www/registry/elevenlabs-ui/ui/bar-visualizer.tsx, MIT).
 * Driven by measured samples, restyled with Lingora tokens. No MediaStream capture here.
 */
import { useEffect, useRef, useState } from 'react'
import {
  barDisplayLevel,
  barLevelsFromSamples,
  connectingSequence,
  highlightIntervalMs,
  listeningHighlightSequence,
  prefersReducedMotion,
  speakingHighlight,
  visualizerState,
} from './visualizer.js'

function highlightFrames(state, columns) {
  if (state === 'thinking' || state === 'listening') return listeningHighlightSequence(columns)
  if (state === 'connecting' || state === 'starting') return connectingSequence(columns)
  if (state === 'speaking') return speakingHighlight(columns)
  return [[]]
}

export default function BarVisualizer({
  channel = 'input',
  active = false,
  processing = false,
  readSamples,
  barCount = 24,
  className = 'audio-bar-visualizer',
}) {
  const element = useRef(null)
  const state = visualizerState({ active, channel, processing })
  const [highlight, setHighlight] = useState([])
  const label = active
    ? (channel === 'output' ? '实际播放波形' : '实际麦克风波形')
    : processing
      ? '正在处理'
      : (channel === 'output' ? '输出静止波形' : '输入静止波形')

  useEffect(() => {
    const reduced = prefersReducedMotion()
    const frames = highlightFrames(state, barCount)
    setHighlight(frames[0] || [])
    if (reduced || frames.length <= 1) return undefined
    let index = 0
    const interval = highlightIntervalMs(state, barCount)
    const timer = setInterval(() => {
      index = (index + 1) % frames.length
      setHighlight(frames[index] || [])
    }, interval)
    return () => clearInterval(timer)
  }, [state, barCount])

  useEffect(() => {
    const bars = element.current?.querySelectorAll('[data-audio-bar]')
    if (!bars) return undefined
    const render = () => {
      const values = barLevelsFromSamples(active ? readSamples?.(channel) : null, barCount)
      bars.forEach((bar, index) => {
        const level = barDisplayLevel(values[index], { active })
        bar.setAttribute('data-level', String(Math.round(level * 100)))
        bar.style.setProperty('--bar-level', String(level))
      })
    }
    render()
    if (active || processing) {
      const timer = setInterval(render, prefersReducedMotion() ? 200 : 32)
      return () => clearInterval(timer)
    }
    return undefined
  }, [active, processing, channel, readSamples, barCount])

  return (
    <div
      ref={element}
      className={className}
      role="img"
      aria-label={label}
      data-active={active}
      data-channel={channel}
      data-state={state}
    >
      {Array.from({ length: barCount }, (_, index) => (
        <i
          key={index}
          data-audio-bar=""
          data-level="14"
          data-highlighted={highlight.includes(index) ? 'true' : 'false'}
          style={{ '--bar-level': 0.14, '--i': index }}
        />
      ))}
    </div>
  )
}
