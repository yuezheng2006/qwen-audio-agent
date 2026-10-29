import { CURATED_MODELS, withModelGuidance } from './model-selection-guide.js'
import { DASHSCOPE_REALTIME_MODEL_PROFILES } from '../../shared/realtime-model-catalog.mjs'
import { getCascadeTtsPlugin } from '../../shared/cascade-tts-plugins.mjs'

// Describes client integration, not a claim that model weights are installed.
const tts = [
  ['dashscope', 'Qwen Audio TTS', '提供 Flash / Plus 模型配置，支持音色与指令参数。', 'DASHSCOPE_API_KEY'],
  ['gemini', 'Gemini 3.8 Flash TTS', '云端逐字合成。预置音色、一句话设计或已复制的 voice id 都可填；持续语气走风格，不读进正文。', 'GOOGLE_API_KEY'],
  ['macos-say', '系统中文音色', '使用 macOS 已安装音色，在本机生成音频，无需密钥。'],
  ['firered', 'FireRedTTS2', '通过本地语音服务合成，可作为级联对话的发声引擎。'],
  ['breeze', 'Breeze-TTS-2', '克隆、设计和指令控制候选；当前客户端按整段音频返回。'],
  ['ming', 'Ming-3.0-TTS', '开源权重：0.5B 为 Qwen2.5-0.5B Dense，Tiny 为 Ling V3 MoE（7.9B 总参 / 1.3B 激活）。支持克隆、文本声音设计、情绪与节奏控制；Tiny 另支持多人对话。需自备 sidecar，本机不安装权重。'],
  ['fish', 'Fish Audio Drama 3', '35B-A3B MoE 模型，支持最多 16 角色场景、点级情绪标签、上下文音频编辑（previous_takes）与 SGLang-Omni 流式部署。', 'FISH_API_KEY'],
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
  { id: 'asr:qwen-audio-3.1-streaming', name: 'Qwen Audio 3.1 ASR Streaming', model: 'qwen-audio-3.1-asr-flash-streaming', category: 'asr', integrated: true, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['realtime', 'cascade'], realtime: '沿用现有百炼 WebSocket recognition，模型 ID 换成 3.1 streaming。', deployment: '云端百炼。CASCADE_STT_MODEL=3.1-streaming。', dialect: '官方列出约 30 种语言，并点名上海、南昌、宁波、客家、杭州、温州、湖南、福建、粤语、苏州。', limitation: '官方能力表不支持说话人分离和情感识别。不替换 3.0 默认模型。', evidence: '百炼语音识别概述已核对 · 2026-10-21', detail: '百炼 WebSocket 实时转写。适合持续转写，不支持说话人分离和情感识别。' },
  { id: 'asr:qwen-audio-3.1-message', name: 'Qwen Audio 3.1 ASR Message', model: 'qwen-audio-3.1-asr-flash-message', category: 'asr', integrated: true, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['realtime'], realtime: '短句 WebSocket。官方说首字和整句更快，并在一句结束后润色。', deployment: '云端百炼。CASCADE_STT_MODEL=3.1-message。', dialect: '与 3.1 streaming 同页的多语言和方言范围。', limitation: '润色是模型行为，没有单独的润色参数。不替换持续转写默认模型。', evidence: '百炼语音识别概述已核对 · 2026-10-21', detail: '短句识别。一句结束后整理文本。' },
  { id: 'asr:qwen-audio-3.1-flash', name: 'Qwen Audio 3.1 ASR Flash', model: 'qwen-audio-3.1-asr-flash', category: 'asr', integrated: true, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['longform'], realtime: '同步 HTTP，不是级联流式 ASR。', deployment: 'POST multimodal-generation，需要 DASHSCOPE_WORKSPACE_ID 和公网音频 URL。', dialect: '模型页写明多语言、方言和转写润色。', limitation: '最长约 5 分钟。说话人分离用 speaker_diarization_enabled。不能放进级联 WebSocket。', evidence: '百炼非实时语音识别已核对 · 2026-10-21', detail: '同步 HTTP 短音频转写。' },
  { id: 'asr:qwen-audio-3.1-filetrans', name: 'Qwen Audio 3.1 ASR Filetrans', model: 'qwen-audio-3.1-asr-flash-filetrans', category: 'asr', integrated: true, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['longform'], realtime: '异步提交后轮询，不是级联流式 ASR。', deployment: 'POST /api/v1/services/audio/asr/transcription，再 GET /api/v1/tasks/{task_id}。', dialect: '官方语言表约 30 种；keep_dialect 可保留方言表述。', limitation: '返回句子时间戳和 speaker_id。官方能力表不支持情感识别。需要公网文件 URL。音频超过 2 小时时不建议开说话人分离。', evidence: '百炼录音文件识别 API 已核对 · 2026-10-21', detail: '异步长文件转写，最长约 12 小时。' },
  { id: 'asr:qwen-audio-3.1-next', name: 'Qwen Audio 3.1 ASR-Next', model: '未公布模型 ID', category: 'asr', integrated: false, serviceKey: 'DASHSCOPE_API_KEY', scenarios: ['longform'], realtime: '不是级联流式 ASR。', deployment: '技术报告描述了该变体；百炼语音识别文档没有可调用的模型 ID。', dialect: '技术报告称家族支持 30 种语言和 16 种中文方言；没有 API 页可核对具体清单。', limitation: '已登记、不可调用。文件转写模型不是 ASR-Next：官方表写明 filetrans 不支持情感识别，也没有环境声、事件定位或音频问答字段。', evidence: 'Qwen-Audio-3.1-ASR 技术报告；百炼语音识别概述已核对 · 2026-10-21', detail: '技术报告中的音频理解变体：情绪、环境声、事件时间、音频问答。当前没有官方模型 ID，因此没有客户端。' },
  { id: 'asr:r2t2', name: '有道 Confucius4-R2T2', model: 'netease-youdao/Confucius4-R2T2', category: 'asr', integrated: true, local: true, detail: '网易有道开源真流式 ASR：人还在说时持续出字，已提交文本只增不改，适合交给 Agent / 工具。' },
  { id: 'asr:whisper', name: 'faster-whisper', category: 'asr', integrated: true, local: true, detail: '通过本地 HTTP 服务识别，具体 Whisper 模型由服务配置。' },
  { id: 'asr:firered', name: 'FireRedASR', model: 'FireRedASR2-AED', category: 'asr', integrated: true, local: true, detail: '面向中文、方言和英文识别，已接入本地服务适配器。' },
  { id: 'asr:hojo', name: 'Hojo-ASR-Multi-V1', model: 'HojoAI/Hojo-ASR-Multi-V1', category: 'asr', integrated: true, local: true, detail: '多语言识别；此前调研重点关注方言、噪声与中英混说场景。' },
  { id: 'asr:ming', name: 'Ming-3.0-ASR-Tiny', model: 'inclusionAI/Ming-3.0-asr-tiny', category: 'asr', integrated: true, local: true, detail: 'Ling-tiny-v3 + 音频编码器（8.6B 总参 / 2B 激活）。支持中英、15 个方言测试集（粤语、闽南语、上海话等）及热词与前文。已接入级联 sidecar，本机不安装权重。' },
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
    id: 'tts:qwen-audio-3.1-flash',
    name: 'Qwen Audio 3.1 TTS Flash',
    model: 'qwen-audio-3.1-tts-flash',
    category: 'tts',
    integrated: true,
    provider: 'dashscope',
    serviceKey: 'DASHSCOPE_API_KEY',
    scenarios: ['cascade', 'realtime'],
    realtime: 'SSE 返回音频块，按句合成后再交给现有播放链路。',
    deployment: 'POST SpeechSynthesizer，需要 DASHSCOPE_WORKSPACE_ID。3.0 仍走原来的 WebSocket。',
    dialect: '模型页写明多语言和方言，以及跨语言音色。',
    limitation: '语速用 input.rate（0.5–2）。情绪和风格标签写在正文里。没有把 3.0 的 instruction 字段当成 3.1 已文档化参数。',
    evidence: '百炼 Qwen-Audio-TTS HTTP API 已核对 · 2026-10-15',
    detail: 'HTTP SpeechSynthesizer。同一音色可跨已支持的语言。',
    usage: '级联与工作室 · 选择模型 qwen-audio-3.1-tts-flash',
  },
  {
    id: 'tts:qwen-audio-3.1-next',
    name: 'Qwen Audio 3.1 TTS-Next',
    model: 'qwen-audio-3.1-tts-next',
    category: 'tts',
    integrated: true,
    provider: 'dashscope',
    serviceKey: 'DASHSCOPE_API_KEY',
    scenarios: ['longform', 'book'],
    realtime: '非流式，一次返回完整音频 URL，不是逐句实时 TTS。',
    deployment: 'POST /api/v1/services/audio/tts/SpeechSynthesizer，需要 DASHSCOPE_WORKSPACE_ID。',
    dialect: '模型页写明中文和英文，不是 3.1 Flash 那份多语言清单。',
    limitation: '可调用，但是整段音频生成。不接受 voice 字段；参考音频用 @voice1 和 references。单次播客最长 240 秒，其他场景 120 秒。级联适配会按当前采样率要单声道 PCM，再交给现有播放链路。',
    evidence: '百炼音频生成 API · 2026-10-11',
    detail: '按文本、时间戳和最多 3 段参考音频生成人声、音效和环境声。官方输出可选 48 kHz。',
    usage: '播客 · 有声书 · 影视和广告声景。模型选 qwen-audio-3.1-tts-next',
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
