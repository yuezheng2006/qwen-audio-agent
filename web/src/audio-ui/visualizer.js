/**
 * Audio visualizer math adapted from ElevenLabs UI
 * (https://github.com/elevenlabs/ui, MIT).
 * Sequences and agent-state mapping only — colors stay Lingora tokens.
 */

import { waveformBars } from '../conversation-status.js'
import { showVoiceAvatar } from '../voice-preview-player.js'

export function connectingSequence(columns) {
  const seq = []
  for (let x = 0; x < columns; x += 1) seq.push([x, columns - 1 - x])
  return seq
}

export function listeningHighlightSequence(columns) {
  const center = Math.floor(columns / 2)
  return [[center], [-1]]
}

export function speakingHighlight(columns) {
  return [Array.from({ length: columns }, (_, index) => index)]
}

export function highlightIntervalMs(state, columns) {
  if (state === 'connecting' || state === 'starting') return 2000 / Math.max(1, columns)
  if (state === 'thinking') return 150
  if (state === 'listening') return 500
  return 1000
}

export function visualizerState({ active = false, channel = 'input', processing = false } = {}) {
  if (processing && !active) return 'thinking'
  if (!active) return 'idle'
  return channel === 'output' ? 'speaking' : 'listening'
}

export function barLevelsFromSamples(samples, count = 24) {
  return waveformBars(samples, count)
}

/** Idle keeps a quiet bar field (not a dotted hairline). Active silence stays at min. */
export function barDisplayLevel(value, { active = false, min = 0.14, max = 1 } = {}) {
  if (!active) return min
  const level = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
  return min + level * (max - min)
}

export function sampleRms(samples) {
  if (!samples?.length) return 0
  let energy = 0
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Number.isFinite(samples[index]) ? Math.max(-1, Math.min(1, samples[index])) : 0
    energy += sample * sample
  }
  return Math.min(1, Math.sqrt(energy / samples.length) * 3)
}

export function headerSessionVoice({ label } = {}) {
  const name = String(label || '').trim()
  const showAvatar = showVoiceAvatar(name)
  return {
    showAvatar,
    avatarName: name,
    textLabel: showAvatar ? '' : name,
  }
}

export function audioStageControls({ outputActive = false, outputMuted = false } = {}) {
  return {
    showInputMicButton: false,
    showStopPlayback: Boolean(outputActive && !outputMuted),
  }
}

export function headerMicAgentState(phase) {
  if (phase === 'listening' || phase === 'starting') return 'listening'
  if (phase === 'speaking') return 'talking'
  if (phase === 'thinking' || phase === 'processing' || phase === 'connecting') return 'thinking'
  return 'idle'
}

export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
