export const TTS_SPEED_OPTIONS = Object.freeze([
  { id: 'slowest', label: '很慢', instruction: '语速很慢', speed: 0.7 },
  { id: 'slow', label: '慢', instruction: '语速偏慢', speed: 0.85 },
  { id: 'normal', label: '正常', instruction: '', speed: 1 },
  { id: 'fast', label: '快', instruction: '语速偏快', speed: 1.15 },
  { id: 'fastest', label: '很快', instruction: '语速很快', speed: 1.3 },
])

export const TTS_TONE_OPTIONS = Object.freeze([
  { id: 'default', label: '默认', instruction: '', pitch: 0 },
  { id: 'deep', label: '深沉', instruction: '声音低沉、厚实', pitch: -4 },
  { id: 'warm', label: '温柔', instruction: '语气温柔、亲切', pitch: -1 },
  { id: 'bright', label: '轻快', instruction: '语气轻快、明亮', pitch: 2 },
  { id: 'whisper', label: '耳语', instruction: '用气声轻轻耳语', pitch: -2 },
])

const EXTRA_MAX = 80

function findOption(list, id, fallbackId) {
  return list.find(item => item.id === id) || list.find(item => item.id === fallbackId)
}

export function composeTtsStyle({ speed = 'normal', tone = 'default', extra = '' } = {}) {
  const speedRow = findOption(TTS_SPEED_OPTIONS, speed, 'normal')
  const toneRow = findOption(TTS_TONE_OPTIONS, tone, 'default')
  const extraText = String(extra || '').trim().slice(0, EXTRA_MAX)
  return {
    speedId: speedRow.id,
    toneId: toneRow.id,
    extra: extraText,
    instruction: [speedRow.instruction, toneRow.instruction, extraText].filter(Boolean).join('，'),
    speed: speedRow.speed,
    pitch: toneRow.pitch,
    vol: 1,
  }
}

export function ttsStyleSelectOptions(list) {
  return list.map(item => ({ value: item.id, label: item.label }))
}
