export const CASCADE_STABLE_STT = 'qwen-audio-3.0-asr-flash-streaming'
export const DICTATION_STABLE_ASR = 'omni-qwen3-asr-0.6b-4bit'

const lanes = Object.freeze([
  Object.freeze({
    id: 'cascade',
    name: '对话，以及文件转录的当前识别服务',
    pick: CASCADE_STABLE_STT,
    verdict: '现在这条最稳',
    why: '级联默认就是这个百炼 WebSocket 模型，配置和测试都锁在它上面。',
    held: 'qwen3-asr-flash-realtime 不是这条协议。fun-asr-realtime 还能用，但部分快照将下线，不作为默认。3.1 要显式切换，不替换默认。',
  }),
  Object.freeze({
    id: 'dictation',
    name: '两分钟内的本机语音输入',
    pick: DICTATION_STABLE_ASR,
    verdict: '装齐后用这条',
    why: '自动选择时，本机 Omni 运行时和模型都在，就用它。只在本机识别，缺模型不会改走云端。',
    held: 'MLX Whisper 只做兼容回退。现有实测换过模型和后端，不能把它说成准确率更高。',
  }),
  Object.freeze({
    id: 'file',
    name: '长音视频和字幕',
    pick: 'configured',
    verdict: '沿用当前识别服务',
    why: '默认提交给当前配置的识别服务，也就是上面的级联模型。',
    held: 'AutoSubs、faster-whisper、mlx-whisper 是可选扩展。预检通过还不等于这次识别已经验证。',
  }),
])

export function transcriptionComparison() {
  return lanes.map(item => ({ ...item }))
}

export function stableTranscription(id) {
  const lane = lanes.find(item => item.id === id)
  if (!lane) throw new TypeError('不支持的转写用途')
  return { ...lane }
}
