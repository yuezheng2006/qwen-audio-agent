export const CLONE_TARGET_SECONDS = 10

// Public-domain classical text gives the recorder a stable, repeatable sample
// for provider comparisons without asking users to improvise a script.
export const CLONE_RECORDING_SCRIPT = '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。'

export const CLONE_GUIDE_TIPS = Object.freeze([
  {
    icon: 'mic',
    title: '录制你自己的声音',
    body: '若使用他人的声音，请确保已获得对方授权。',
  },
  {
    icon: 'moonStars',
    title: '选择安静的环境',
    body: '请按页面文案完整朗读，保持平时的语速和语调。',
  },
  {
    icon: 'speaker',
    title: '口齿清晰',
    body: '一次说完，避免音乐、风扇和多人同时说话。',
  },
])

export const CLONE_PAGE_SUMMARY = '按稿朗读约 10 秒，录音会自动停止。'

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
  if (hasSample) return '样本已录入'
  if (sourceMode === 'upload') return '选择文件'
  return '点按开始'
}

export function cloneSampleFilename(blob, fallback = '我的声音样本') {
  const named = blob instanceof File ? String(blob.name || '').trim() : ''
  if (named && !/[\\/]/.test(named)) return named
  const type = String(blob?.type || '').toLowerCase()
  const ext = type.includes('wav') ? 'wav'
    : type.includes('mpeg') || type.includes('mp3') ? 'mp3'
    : type.includes('mp4') || type.includes('m4a') ? 'm4a'
    : type.includes('ogg') ? 'ogg'
    : type.includes('flac') ? 'flac'
    : type.includes('webm') ? 'webm'
    : 'wav'
  return `${fallback}.${ext}`
}

export function cloneOrbState({ recording = false, busy = false, hasSample = false } = {}) {
  if (recording) return 'listening'
  if (busy) return 'thinking'
  if (hasSample) return 'talking'
  return 'idle'
}
