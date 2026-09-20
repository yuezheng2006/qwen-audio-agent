export const CLONE_TARGET_SECONDS = 15

export const CLONE_GUIDE_TIPS = Object.freeze([
  {
    icon: 'mic',
    title: '录制你自己的声音',
    body: '若使用他人的声音，请确保已获得对方授权。',
  },
  {
    icon: 'moonStars',
    title: '选择安静的环境',
    body: '自然、流畅地说 5–15 秒，用平时的语调和说话方式。',
  },
  {
    icon: 'speaker',
    title: '口齿清晰',
    body: '一次说完，避免音乐、风扇和多人同时说话。',
  },
])

export const CLONE_PAGE_SUMMARY = '仅需 5–15 秒清晰人声即可克隆音色。'

export function formatCloneClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function formatCloneTimer(elapsedSeconds, limitSeconds = CLONE_TARGET_SECONDS) {
  return `${formatCloneClock(elapsedSeconds)} / ${formatCloneClock(limitSeconds)}`
}

export function cloneCallHint({
  recording = false,
  busy = false,
  sourceMode = 'record',
  hasSample = false,
} = {}) {
  if (busy && !recording) return '准备中'
  if (recording) return '我在听'
  if (hasSample) return '可以提取'
  if (sourceMode === 'upload') return '选择文件'
  return '点按开始'
}

export function cloneOrbState({ recording = false, busy = false, hasSample = false } = {}) {
  if (recording) return 'listening'
  if (busy) return 'thinking'
  if (hasSample) return 'talking'
  return 'idle'
}
