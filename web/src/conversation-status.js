export const CONVERSATION_CHROME = Object.freeze([
  'idle',
  'listening',
  'thinking',
  'speaking',
  'muted',
])

export const HEARING_RMS = 0.06

export function hearingFromRms(rms) {
  return Number(rms) > HEARING_RMS
}

function chromeOf(phase) {
  if (phase === 'listening' || phase === 'thinking' || phase === 'speaking' || phase === 'muted') return phase
  return 'idle'
}

function status(phase, extra = {}) {
  const captions = {
    idle: '待命',
    muted: '静音',
    listening: '聆听',
    thinking: '思考',
    speaking: '播报',
    connecting: '连接中',
  }
  const next = {
    phase,
    chrome: chromeOf(phase),
    label: '',
    detail: '',
    ...extra,
  }
  next.caption = extra.caption || captions[phase] || next.label || ''
  return next
}

export function conversationStatus({
  connectionState,
  voiceState,
  enabled,
  inputReady,
  outputActive,
  error,
  ownership,
  blocked,
  inputHearing = false,
} = {}) {
  if (connectionState === 'hidden') {
    return status('idle', { action: '开始说话' })
  }
  if (blocked === 'client_occupied') {
    return status('occupied', {
      label: '语音被占用',
      detail: '其他窗口正在使用语音输入。',
      action: '切换到此窗口',
      takeover: true,
    })
  }
  if (ownership === 'busy') {
    return status('occupied', {
      label: '语音被占用',
      detail: '其他窗口正在使用语音输入。',
      action: '切换到此窗口',
      takeover: true,
    })
  }
  if (connectionState === 'unavailable' || voiceState === 'error' || error) {
    return status('error', {
      label: '连接异常',
      detail: error || '连接已中断，请重新连接。',
      action: '重新连接',
      retry: true,
    })
  }
  if (connectionState === 'connecting') {
    return status('connecting', {
      label: '连接中',
      detail: '',
      action: '连接中…',
      disabled: true,
    })
  }
  if (connectionState !== 'connected') {
    return status('idle', { action: '开始说话' })
  }

  const playing = Boolean(outputActive)
  const captureLive = Boolean(enabled)

  if (captureLive && inputHearing && playing) {
    return status('listening', { action: '结束聆听' })
  }
  if (playing) {
    return status('speaking', { action: '打断回复' })
  }
  if (voiceState === 'processing' || voiceState === 'thinking') {
    return status('thinking', { action: captureLive ? '结束聆听' : '开始说话' })
  }
  if (captureLive) {
    return status('listening', { action: '结束聆听', live: Boolean(inputReady) })
  }
  return status('muted', { action: '开始说话' })
}

const CHIP_LABELS = Object.freeze({
  idle: '待命',
  muted: '待命',
  listening: '聆听',
  thinking: '思考',
  speaking: '播报',
})

const CAPTURE_HINTS = Object.freeze({
  listening: '我在听',
  thinking: '思考中',
  speaking: '正在说',
  connecting: '连接中',
  occupied: '被占用',
  error: '点按重连',
})

export function sessionChip(status = {}) {
  const phase = status.phase
  if (phase === 'error' || phase === 'occupied') {
    return { label: status.label || '连接异常', tone: 'error' }
  }
  if (phase === 'connecting') return { label: '连接中', tone: 'wait' }
  const chrome = status.chrome || 'idle'
  return { label: CHIP_LABELS[chrome] || '待命', tone: chrome }
}

export function captureHint(status = {}) {
  const phase = status.phase
  if (phase === 'occupied' || phase === 'error' || phase === 'connecting') {
    return status.label || CAPTURE_HINTS[phase] || '点按开始'
  }
  if (CAPTURE_HINTS[phase]) return CAPTURE_HINTS[phase]
  return CAPTURE_HINTS[status.chrome] || '点按开始'
}

export function capturePrimaryAction(status = {}, {
  outputActive = false,
  voiceEnabled = false,
  waitingForVoice = false,
} = {}) {
  if (status.takeover) return 'takeover'
  if (status.retry) return 'retry'
  if (outputActive || status.phase === 'speaking' || status.chrome === 'speaking') return 'interrupt'
  if (voiceEnabled || waitingForVoice) return 'disable'
  return 'enable'
}

export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0)
  const minutes = String(Math.floor(total / 60)).padStart(2, '0')
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}

export function waveformBars(samples, count = 48) {
  const bars = new Array(count).fill(0)
  if (!samples?.length) return bars
  for (let bar = 0; bar < count; bar += 1) {
    const start = Math.floor(bar * samples.length / count)
    const end = Math.max(start + 1, Math.floor((bar + 1) * samples.length / count))
    let energy = 0
    for (let index = start; index < end; index += 1) {
      const sample = Number.isFinite(samples[index]) ? Math.max(-1, Math.min(1, samples[index])) : 0
      energy += sample * sample
    }
    bars[bar] = Math.min(1, Math.sqrt(energy / (end - start)) * 3)
  }
  return bars
}
