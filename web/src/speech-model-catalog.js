import { CURATED_MODELS, withModelGuidance } from './model-selection-guide.js'
import { DASHSCOPE_REALTIME_MODEL_PROFILES } from '../../shared/realtime-model-catalog.mjs'
import { getCascadeTtsPlugin } from '../../shared/cascade-tts-plugins.mjs'

// Describes client integration, not a claim that model weights are installed.
const tts = [
  ['dashscope', 'Qwen Audio TTS', '提供 Flash / Plus 模型配置，支持音色与指令参数。', 'DASHSCOPE_API_KEY'],
  ['macos-say', '系统中文音色', '使用 macOS 已安装音色，在本机生成音频，无需密钥。'],
  ['firered', 'FireRedTTS2', '通过本地语音服务合成，可作为级联对话的发声引擎。'],
  ['breeze', 'Breeze-TTS-2', '克隆、设计和指令控制候选；当前客户端按整段音频返回。'],
  ['fish', 'Fish Audio S2.1', '支持参考音色 ID 与延迟偏好配置。', 'FISH_API_KEY'],
  ['minimax', 'MiniMax Speech', '使用云端模型与音色 ID 生成语音。', 'MINIMAX_API_KEY'],
  ['listenhub', 'ListenHub FlowTTS', '播客生成、云端说话人 ID，可接入工作室和级联语音。', 'LISTENHUB_API_KEY'],
  ['voicebox', 'Voicebox 语音服务', '连接本地语音服务；具体模型由该服务管理。'],
].map(([provider, name, detail, serviceKey]) => {
  const plugin = getCascadeTtsPlugin(provider)
  return { id: `tts:${provider}`, name, detail, serviceKey, category: 'tts', provider,
    local: plugin.platform.dataBoundary === 'local', integrated: true,
    model: plugin.resolveConfig({}, { sharedKey: '' }).model || (provider === 'macos-say' ? '系统音色' : '由服务选择'),
    usage: provider === 'macos-say' || provider === 'dashscope' || provider === 'listenhub' ? '工作室 · 文稿生成' : '实时对话 · 级联发声（需配置对应引擎）' }
})

const REGISTERED_MODEL_CATALOG = [
  {
    id: 'llm:minicpm5-2b', name: 'MiniCPM5-2B', model: 'openbmb/MiniCPM5-2B',
    category: 'llm', local: true, integrated: false,
    detail: '官方已发布的 2B 语言模型，面向本地助手、工具调用与资源受限场景。',
    usage: '规划用途：级联对话的文本推理与工具调用；不承担语音识别或语音合成。',
    note: '官方提供 GGUF / MLX 等变体；本机速度与工具调用尚未验证。',
  },
  { id: 'asr:dashscope', name: 'Qwen Audio ASR', model: 'qwen-audio-3.0-asr-flash-streaming', category: 'asr', integrated: true, serviceKey: 'DASHSCOPE_API_KEY', detail: '流式识别，向级联对话提供中间文本与最终转写。' },
  { id: 'asr:qwen-audio-3.1-next', name: 'Qwen Audio 3.1 ASR-Next', model: 'qwen-audio-3.1-asr-flash-filetrans', category: 'asr', integrated: false, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['longform'], realtime: '文件转写模型，不替换当前级联流式 ASR。', deployment: '云端能力已公布；接入前需确认正式 API 契约。', dialect: '支持多语言与方言，具体覆盖按正式模型文档核验。', limitation: '当前仅登记能力，尚未接入文件转写和音频问答适配器。', evidence: 'Qwen Audio 3.1 发布说明 · 2026-09-18', detail: '面向文件转写与音频理解，支持说话人、时间戳、声音事件和音频问答；当前级联流式协议不能直接替换为该模型。' },
  { id: 'asr:r2t2', name: '有道 Confucius4-R2T2', model: 'netease-youdao/Confucius4-R2T2', category: 'asr', integrated: true, local: true, detail: '网易有道开源真流式 ASR：人还在说时持续出字，已提交文本只增不改，适合交给 Agent / 工具。' },
  { id: 'asr:whisper', name: 'faster-whisper', category: 'asr', integrated: true, local: true, detail: '通过本地 HTTP 服务识别，具体 Whisper 模型由服务配置。' },
  { id: 'asr:firered', name: 'FireRedASR', model: 'FireRedASR2-AED', category: 'asr', integrated: true, local: true, detail: '面向中文、方言和英文识别，已接入本地服务适配器。' },
  { id: 'asr:hojo', name: 'Hojo-ASR-Multi-V1', model: 'HojoAI/Hojo-ASR-Multi-V1', category: 'asr', integrated: true, local: true, detail: '多语言识别；此前调研重点关注方言、噪声与中英混说场景。' },
  { id: 'asr:qwen3', name: 'Qwen3-ASR', category: 'asr', integrated: false, local: true, detail: '官方支持多语言、中文方言与流式 / 离线推理；尚未注册客户端适配器。' },
  {
    id: 'realtime:minicpm-o',
    name: 'MiniCPM-o 4.5',
    model: 'openbmb/MiniCPM-o-4_5',
    category: 'realtime',
    integrated: true,
    local: true,
    serviceKey: 'MINICPM_O_REALTIME_URL',
    detail: '面壁智能全双工 Realtime。先启动本机或兼容服务，再在账号与密钥填写 ws 地址。',
    usage: '实时对话 · 本地全双工前台',
  },
  {
    id: 'realtime:speech-to-speech',
    name: 'Hugging Face Speech-to-Speech',
    model: 'speech-to-speech',
    category: 'realtime',
    integrated: true,
    local: true,
    serviceKey: 'SPEECH_TO_SPEECH_REALTIME_URL',
    detail: '本机 VAD、识别、语言模型和合成组成的 OpenAI Realtime 兼容服务。',
    usage: '实时对话 · 本地全双工前台',
  },
  {
    id: 'tts:qwen-audio-3.1-next',
    name: 'Qwen Audio 3.1 TTS-Next',
    model: 'Qwen Audio 3.1 TTS-Next',
    category: 'tts',
    integrated: false,
    scenarios: ['longform', 'book'],
    realtime: '面向一次性音频创作，不是当前实时对话 TTS。',
    deployment: '正式 API 模型 ID 尚未公布。',
    dialect: '发布说明称支持多语言与方言；具体音色和语言清单待正式文档。',
    limitation: '仅登记产品方向，不能作为已接入模型调用。',
    evidence: 'Qwen Audio 3.1 发布说明 · 2026-09-18',
    detail: '统一生成语音、音效与背景音频；公开 API 尚未提供稳定模型 ID，因此仅登记能力，不冒充已接入。',
    usage: '规划用途：有声书 · 播客 · 游戏 · 广告音频创作',
  },
  ...DASHSCOPE_REALTIME_MODEL_PROFILES.map(model => ({
    id: `realtime:${model.id}`, model: model.id, name: model.label, category: 'realtime', integrated: true, serviceKey: 'DASHSCOPE_API_KEY',
    detail: model.family === 'omni' ? '音频与文本实时交互，支持工具调用；客户端暂未开放图像输入。' : '实时音频对话与工具调用，采用智能轮次检测。',
    usage: '实时对话 · 原生实时引擎',
  })),
  ...tts,
]

export const SPEECH_MODEL_CATALOG = [...REGISTERED_MODEL_CATALOG, ...CURATED_MODELS].map(withModelGuidance)

export function modelReadiness(model, environment) {
  if (!model.integrated) return '待接入'
  if (model.provider === 'macos-say') return environment?.localSpeech ? '本机已就绪' : '系统音色待检查'
  if (model.local) return '本地服务待检查'
  return environment?.services?.[model.serviceKey] ? '密钥已配置 · 待验证' : '云端配置待检查'
}
