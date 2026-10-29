import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { conversationStatus, waveformBars, hearingFromRms, CONVERSATION_CHROME, sessionChip, captureHint, capturePrimaryAction, formatElapsed } from '../src/conversation-status.js'

test('conversation status never labels disconnected or failed audio as ready', () => {
  for (const enabled of [true, false]) {
    const status = conversationStatus({ connectionState: 'unavailable', enabled, voiceState: 'idle' })
    assert.equal(status.phase, 'error')
    assert.equal(status.chrome, 'idle')
    assert.equal(status.retry, true)
    assert.equal(status.action, '重新连接')
    assert.doesNotMatch(status.label + status.detail, /准备好了|就绪|READY|麦克风已关闭/)
  }
  assert.equal(conversationStatus({ connectionState: 'connected', voiceState: 'error', error: '', enabled: true, inputReady: true }).phase, 'error')
  assert.equal(conversationStatus({ connectionState: 'connected', error: '麦克风权限被拒绝', enabled: true }).phase, 'error')
})

test('conversation chrome is a single source of truth', () => {
  const connected = { connectionState: 'connected' }
  assert.deepEqual(CONVERSATION_CHROME, ['idle', 'listening', 'thinking', 'speaking', 'muted'])
  assert.equal(conversationStatus({ connectionState: 'hidden' }).chrome, 'idle')
  assert.equal(conversationStatus({ ...connected, enabled: false }).phase, 'muted')
  assert.equal(conversationStatus({ ...connected, enabled: false }).label, '')
  assert.equal(conversationStatus({ ...connected, enabled: true }).phase, 'listening')
  assert.equal(conversationStatus({ ...connected, enabled: true, inputReady: true }).phase, 'listening')
  assert.equal(conversationStatus({ ...connected, voiceState: 'processing' }).phase, 'thinking')
  assert.equal(conversationStatus({ ...connected, enabled: false, outputActive: true }).phase, 'speaking')
  assert.doesNotMatch(
    conversationStatus({ ...connected, enabled: false }).label
      + conversationStatus({ ...connected, enabled: true }).label,
    /麦克风已关闭|正在开启麦克风|暂无播报/,
  )
})

test('conversation status distinguishes ownership, connecting, capture, playback and silent thinking', () => {
  const connected = { connectionState: 'connected' }
  const occupied = conversationStatus({ connectionState: 'unavailable', error: 'network', blocked: 'client_occupied' })
  assert.equal(occupied.phase, 'occupied')
  assert.equal(occupied.label, '语音被占用')
  assert.equal(occupied.takeover, true)
  assert.equal(occupied.action, '抢占语音')
  assert.equal(capturePrimaryAction(occupied), 'takeover')
  assert.equal(conversationStatus({ ...connected, ownership: 'busy' }).phase, 'occupied')
  assert.equal(conversationStatus({ ...connected, ownership: 'busy' }).takeover, true)
  assert.equal(conversationStatus({ ...connected, ownership: 'busy' }).action, '抢占语音')
  assert.equal(conversationStatus({ connectionState: 'connecting' }).disabled, true)
  assert.equal(conversationStatus({ connectionState: 'hidden' }).chrome, 'idle')
  assert.equal(conversationStatus({
    connectionState: 'hidden',
    blocked: 'client_occupied',
    ownership: 'busy',
  }).phase, 'idle')
  assert.equal(conversationStatus({ ...connected, voiceState: 'speaking', enabled: false }).phase, 'muted')
  assert.equal(conversationStatus({ ...connected, voiceState: 'speaking', outputActive: true, enabled: false }).phase, 'speaking')
})

test('waveform uses finite measured sample energy and remains flat without audio', () => {
  assert.deepEqual(waveformBars(null, 4), [0, 0, 0, 0])
  assert.deepEqual(waveformBars(new Float32Array(8), 4), [0, 0, 0, 0])
  assert.deepEqual(waveformBars([0, 0, .5, -.5, 0, 0, .1, -.1], 4), [0, 1, 0, .30000000000000004])
  assert.deepEqual(waveformBars([NaN, Infinity, -Infinity, 0], 4), [0, 0, 0, 0])
  assert(waveformBars([5, -5], 2).every(value => value === 1))
})

test('session chip and capture hint follow chrome without duplicating mic copy', () => {
  assert.deepEqual(sessionChip(conversationStatus({ connectionState: 'hidden' })), { label: '待命', tone: 'idle' })
  assert.equal(sessionChip(conversationStatus({ connectionState: 'connected', enabled: true })).label, '聆听')
  assert.equal(sessionChip(conversationStatus({ connectionState: 'connected', outputActive: true })).tone, 'speaking')
  assert.equal(sessionChip(conversationStatus({ connectionState: 'unavailable' })).tone, 'error')
  assert.equal(captureHint(conversationStatus({ connectionState: 'hidden' })), '点按开始')
  assert.equal(captureHint(conversationStatus({ connectionState: 'connected', enabled: true })), '我在听')
  assert.equal(captureHint(conversationStatus({
    connectionState: 'unavailable',
    blocked: 'client_occupied',
  })), '语音被占用')
  assert.equal(formatElapsed(0), '00:00')
  assert.equal(formatElapsed(125000), '02:05')
  assert.equal(formatElapsed(-12), '00:00')
  assert.doesNotMatch(
    `${sessionChip(conversationStatus({ connectionState: 'connected', enabled: false })).label}${captureHint(conversationStatus({ connectionState: 'hidden' }))}`,
    /开启麦克风|关闭麦克风/,
  )
})

test('playback and barge-in follow measured audio rather than the server turn label', () => {
  const connected = { connectionState: 'connected', enabled: true, inputReady: true }
  assert.equal(conversationStatus({ ...connected, voiceState: 'thinking', outputActive: true }).phase, 'speaking')
  assert.equal(conversationStatus({ ...connected, voiceState: 'speaking', outputActive: false }).phase, 'listening')
  assert.equal(conversationStatus({ ...connected, enabled: false, outputActive: true }).phase, 'speaking')
  assert.equal(conversationStatus({ ...connected, outputActive: true, inputHearing: true }).phase, 'listening')
  assert.equal(hearingFromRms(0.02), false)
  assert.equal(hearingFromRms(0.2), true)
})

test('conversation messages hug content as raised bubbles, not full-width bars', () => {
  const css = readFileSync(new URL('../src/conversation-workspace.css', import.meta.url), 'utf8')
  assert.match(css, /article\.companion \{ width: fit-content/)
  assert.match(css, /article \.message-body \{ width: fit-content/)
  assert.match(css, /background: var\(--color-chat-raised\)/)
  assert.match(css, /border-radius: var\(--space-4\) var\(--space-4\) var\(--space-4\) var\(--space-1\)/)
  assert.match(css, /article\.user \.message-body \{[^}]*border-radius: var\(--space-4\) var\(--space-4\) var\(--space-1\) var\(--space-4\)/s)
  assert.doesNotMatch(css, /article\.companion \{ width: min\(100%/)
  assert.doesNotMatch(css, /\.messages article \{[^}]*background: var\(--color-chat-panel\)/s)
})

test('occupied voice offers an explicit session takeover instead of waiting', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  const voice = readFileSync(new URL('../src/realtime/useRealtimeVoice.js', import.meta.url), 'utf8')
  const panel = readFileSync(new URL('../src/ConversationAudioPanel.jsx', import.meta.url), 'utf8')
  assert.match(app, /action === 'takeover'/)
  assert.match(app, /takeoverConnection/)
  assert.match(voice, /takeover: takeoverRequested/)
  assert.match(voice, /takeoverConnection/)
  assert.match(panel, /status\.takeover &&/)
  assert.match(panel, /\{status\.action\}/)
})
