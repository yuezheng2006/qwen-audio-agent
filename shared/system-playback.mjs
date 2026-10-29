/** System-playback captions. Capture only a real loopback input. */

export const CAPTURE_MICROPHONE = 'microphone'
export const CAPTURE_SYSTEM_PLAYBACK = 'system-playback'

const LOOPBACK_LABEL = /blackhole|soundflower|loopback|vb-?audio|vb-?cable|cable output|stereo mix|wave out mix|what u hear|monitor of|snd-aloop|virtual audio cable/i

export function normalizePlaybackPlatform(platform = '') {
  const value = String(platform || '').trim().toLowerCase()
  if (!value) return 'unknown'
  if (value === 'darwin' || value === 'mac' || value === 'macos' || value.includes('mac')) return 'darwin'
  if (value === 'win32' || value === 'windows' || value.startsWith('win')) return 'win32'
  if (value === 'linux' || (value.includes('linux') && !value.includes('android'))) return 'linux'
  return 'unknown'
}

export function detectClientPlatform(nav = globalThis.navigator) {
  return normalizePlaybackPlatform(nav?.userAgentData?.platform || nav?.platform || nav?.userAgent || '')
}

export function isLikelyLoopbackInput(device) {
  if (!device) return false
  if (device.kind && device.kind !== 'audioinput') return false
  return LOOPBACK_LABEL.test(String(device.label || ''))
}

export function systemPlaybackGuidance(platform) {
  switch (normalizePlaybackPlatform(platform)) {
    case 'darwin':
      return 'macOS 需要把系统输出送到虚拟输入（例如你自行安装的 BlackHole）。本构建没有 ScreenCaptureKit，也不会安装虚拟声卡。未选中回环输入时不会开始采集。'
    case 'win32':
      return '本构建没有 WASAPI loopback。只有浏览器列出「立体声混音」或虚拟声卡时才能转写播放内容。'
    case 'linux':
      return '本构建没有直接接 PulseAudio / PipeWire。只有浏览器列出 Monitor 或虚拟声卡时才能转写播放内容。'
    default:
      return '选择浏览器列出的回环输入后再开始。没有回环设备时不会把麦克风当成系统播放。'
  }
}

export function playbackCaptureError(plan) {
  if (!plan || plan.status === 'ready') return ''
  if (plan.status === 'choose') return '有多个回环输入，请先选定一个再开始播放内容转写。'
  if (plan.status === 'needs-labels') return '浏览器隐藏了设备名称。先允许一次麦克风权限以显示名称，允许后仍需选中回环输入才会采集。'
  return plan.guidance || systemPlaybackGuidance(plan.platform)
}

export function planSystemPlaybackCapture({ devices = [], selectedDeviceId = '', platform } = {}) {
  const guidance = systemPlaybackGuidance(platform)
  const inputs = devices.filter(device => !device?.kind || device.kind === 'audioinput')
  const labelled = inputs.filter(device => String(device.label || '').trim())
  const selected = inputs.find(device => device.deviceId && device.deviceId === selectedDeviceId)
  if (selected) {
    return {
      status: 'ready',
      deviceId: selected.deviceId,
      label: String(selected.label || '').trim() || selected.deviceId,
      loopback: isLikelyLoopbackInput(selected),
      explicit: true,
      guidance,
    }
  }
  if (inputs.length > 0 && labelled.length === 0) {
    return { status: 'needs-labels', guidance, reason: 'device-labels-hidden' }
  }
  const candidates = inputs.filter(isLikelyLoopbackInput)
  if (candidates.length === 1) {
    return {
      status: 'ready',
      deviceId: candidates[0].deviceId,
      label: String(candidates[0].label || '').trim(),
      loopback: true,
      explicit: false,
      guidance,
    }
  }
  if (candidates.length > 1) {
    return { status: 'choose', candidates, guidance, reason: 'multiple-loopback-inputs' }
  }
  return { status: 'unavailable', guidance, reason: 'no-loopback-input' }
}

export function resolveCaptureRequest({ capture, devices, selectedDeviceId, platform } = {}) {
  if (capture !== CAPTURE_SYSTEM_PLAYBACK) return { kind: CAPTURE_MICROPHONE }
  const plan = planSystemPlaybackCapture({ devices, selectedDeviceId, platform })
  if (plan.status !== 'ready') {
    return { kind: 'reject', message: playbackCaptureError(plan), plan }
  }
  return { kind: CAPTURE_SYSTEM_PLAYBACK, deviceId: plan.deviceId, plan }
}

export function systemPlaybackConstraints(deviceId) {
  const audio = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  }
  if (deviceId) audio.deviceId = { exact: deviceId }
  return { audio }
}
