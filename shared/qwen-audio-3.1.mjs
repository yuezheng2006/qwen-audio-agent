/**
 * Official Bailian / Model Studio IDs checked against current docs (2026-10-21).
 * ASR-Next has a technical report and no published model ID here on purpose.
 */

export const QWEN_AUDIO_31_ASR_STREAMING = 'qwen-audio-3.1-asr-flash-streaming'
export const QWEN_AUDIO_31_ASR_MESSAGE = 'qwen-audio-3.1-asr-flash-message'
export const QWEN_AUDIO_31_ASR_FLASH = 'qwen-audio-3.1-asr-flash'
export const QWEN_AUDIO_31_ASR_FILETRANS = 'qwen-audio-3.1-asr-flash-filetrans'
export const QWEN_AUDIO_31_TTS_FLASH = 'qwen-audio-3.1-tts-flash'
export const QWEN_AUDIO_31_TTS_NEXT = 'qwen-audio-3.1-tts-next'

const DASHSCOPE_HTTP_REGIONS = new Set(['cn-beijing', 'ap-southeast-1'])

const HTTP_ONLY_ASR = new Set([
  QWEN_AUDIO_31_ASR_FLASH,
  QWEN_AUDIO_31_ASR_FILETRANS,
  'qwen-audio-3.0-asr-flash',
  'qwen-audio-3.0-asr-flash-filetrans',
])

export function isQwenAudio31HttpAsr(model) {
  return HTTP_ONLY_ASR.has(String(model || '').trim())
}

export function normalizeQwenAudio31AsrModel(raw) {
  const value = String(raw || '').trim()
  const key = value.toLowerCase()
  if (key === '3.1' || key === '3.1-streaming' || key === 'qwen-audio-3.1-asr') {
    return QWEN_AUDIO_31_ASR_STREAMING
  }
  if (key === '3.1-message') return QWEN_AUDIO_31_ASR_MESSAGE
  if (key === '3.1-file' || key === '3.1-flash-file') return QWEN_AUDIO_31_ASR_FLASH
  if (key === '3.1-filetrans' || key === 'filetrans') return QWEN_AUDIO_31_ASR_FILETRANS
  return value
}

export function dashscopeWorkspaceOrigin(workspaceId, region = 'cn-beijing') {
  const id = String(workspaceId || '').trim()
  const selected = String(region || 'cn-beijing').trim() || 'cn-beijing'
  if (!id) return ''
  if (!/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error('DASHSCOPE_WORKSPACE_ID 含有非法字符')
  }
  if (!DASHSCOPE_HTTP_REGIONS.has(selected)) {
    throw new Error(`不支持的百炼地域：${selected}`)
  }
  return `https://${id}.${selected}.maas.aliyuncs.com`
}
