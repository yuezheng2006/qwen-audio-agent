/**
 * User-supplied cloud secrets. The settings page is the only place to enter
 * these values. Status APIs expose booleans, never the secret itself.
 */
export const SERVICE_CREDENTIALS = Object.freeze([
  {
    key: 'LING_STUDIO_API_KEY',
    group: '语音理解',
    label: 'Ling Studio',
    product: 'Ming-3.0-audio-flash',
    detail: '语音理解与口述需求整理；音频上传至蚂蚁百灵 API',
    applyUrl: 'https://chat.ant-ling.com',
    applyLabel: '去 Ling Studio 开通',
  },
  {
    key: 'DASHSCOPE_API_KEY',
    group: '语音与合成',
    label: '阿里云百炼',
    product: '通义语音',
    detail: '实时语音、声音设计、云端配音和声音克隆',
    applyUrl: 'https://bailian.console.aliyun.com/?tab=model#/api-key',
    applyLabel: '去申请并开通',
  },
  {
    key: 'ARK_API_KEY',
    group: '语音与合成',
    label: '火山方舟',
    product: 'Seed Audio 1.5',
    detail: '文生音频、参考音频生成、分轨与视频翻配',
    applyUrl: 'https://console.volcengine.com/ark/region:cn-beijing/apiKey',
    applyLabel: '去火山方舟管理',
  },
  {
    key: 'FISH_API_KEY',
    group: '语音与合成',
    label: 'Fish Audio',
    product: 'Fish Audio',
    detail: '导入已有音色 ID',
    applyUrl: 'https://fish.audio/app/api-keys/',
    applyLabel: '去申请并开通',
  },
  {
    key: 'MINIMAX_API_KEY',
    group: '语音与合成',
    label: 'MiniMax',
    product: 'MiniMax',
    detail: '语音合成、克隆和歌曲',
    applyUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    applyLabel: '去申请并开通',
  },
  {
    key: 'LISTENHUB_API_KEY',
    group: '语音与合成',
    label: 'ListenHub',
    product: 'ListenHub',
    detail: '播客生成、语音合成，或导入说话人 ID',
    applyUrl: 'https://www.listenhub.ai/',
    applyLabel: '去开通服务',
  },
  {
    key: 'STEPFUN_API_KEY',
    group: '实时前台',
    label: '阶跃星辰',
    product: 'Step Audio Realtime',
    detail: 'StepAudio 实时语音前台',
    applyUrl: 'https://platform.stepfun.com/',
    applyLabel: '去申请并开通',
  },
  {
    key: 'OPENAI_API_KEY',
    group: '实时前台',
    label: 'OpenAI',
    product: 'GPT-Live / Realtime',
    detail: 'OpenAI 实时语音前台',
    applyUrl: 'https://platform.openai.com/api-keys',
    applyLabel: '去申请并开通',
  },
  {
    key: 'GOOGLE_API_KEY',
    group: '实时前台',
    label: 'Google',
    product: 'Gemini Live',
    detail: 'Gemini Live 实时语音前台',
    applyUrl: 'https://aistudio.google.com/apikey',
    applyLabel: '去申请并开通',
  },
  {
    key: 'MINICPM_O_REALTIME_URL',
    group: '本地实时前台',
    label: '面壁 MiniCPM-o',
    product: 'MiniCPM-o 4.5',
    detail: '本机或兼容云端的 Realtime 地址。填好后可在对话页选「面壁 MiniCPM-o」',
    input: 'url',
    placeholder: 'ws://127.0.0.1:8006/v1/realtime?mode=audio',
    applyUrl: 'https://github.com/OpenBMB/MiniCPM-o-demo',
    applyLabel: '查看部署说明',
  },
  {
    key: 'MINICPM_O_AUTH_TOKEN',
    group: '本地实时前台',
    label: '面壁鉴权',
    product: 'MiniCPM-o Bearer',
    detail: '服务要求 Bearer 时再填，可留空',
    applyUrl: '',
    applyLabel: '',
  },
  {
    key: 'SPEECH_TO_SPEECH_REALTIME_URL',
    group: '本地实时前台',
    label: 'Speech-to-Speech',
    product: 'Hugging Face speech-to-speech',
    detail: '本机 OpenAI Realtime 兼容地址。填好后可在对话页选「本机 Speech-to-Speech」',
    input: 'url',
    placeholder: 'ws://127.0.0.1:8765/v1/realtime',
    applyUrl: 'https://github.com/huggingface/speech-to-speech',
    applyLabel: '查看部署说明',
  },
  {
    key: 'SPEECH_TO_SPEECH_AUTH_TOKEN',
    group: '本地实时前台',
    label: 'S2S 鉴权',
    product: 'speech-to-speech Bearer',
    detail: '服务在认证代理后时再填，可留空',
    applyUrl: '',
    applyLabel: '',
  },
  {
    key: 'MUREKA_API_KEY',
    group: '歌曲',
    label: 'Mureka',
    product: 'Mureka',
    detail: '歌词生成歌曲',
    applyUrl: 'https://platform.mureka.cn/',
    applyLabel: '去申请并开通',
  },
  {
    key: 'SINGING_ACE_API_KEY',
    group: '歌曲',
    label: 'ACE-Step',
    product: 'ACE-Step',
    detail: '本机歌曲服务可选鉴权',
    applyUrl: '',
    applyLabel: '',
  },
  {
    key: 'LIVEAVATAR_API_KEY',
    group: '数字人',
    label: 'LiveAvatar',
    product: 'LiveAvatar',
    detail: '对话数字人；Sandbox 可不填',
    applyUrl: 'https://liveavatar.com/',
    applyLabel: '去申请并开通',
  },
])

export const SERVICE_CREDENTIAL_KEYS = Object.freeze(
  SERVICE_CREDENTIALS.map(item => item.key),
)

export function serviceCredentialDefinition(key) {
  return SERVICE_CREDENTIALS.find(item => item.key === key) || null
}

export function validateServiceCredential(key, value) {
  const item = serviceCredentialDefinition(key)
  if (!item) throw Object.assign(new Error('不支持的配置项'), { status: 400 })
  if (item.input !== 'url') return
  let url
  try {
    url = new URL(value)
  } catch {
    throw Object.assign(new Error(`${item.label} 必须是 ws:// 或 wss:// 地址`), { status: 400 })
  }
  if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password) {
    throw Object.assign(new Error(`${item.label} 必须是 ws:// 或 wss:// 地址`), { status: 400 })
  }
}

export function serviceCredentialFlags(env = {}) {
  return Object.fromEntries(
    SERVICE_CREDENTIAL_KEYS.map(key => [key, Boolean(String(env[key] || '').trim())]),
  )
}

export function serviceCredentialGroups(items = SERVICE_CREDENTIALS) {
  const groups = []
  for (const item of items) {
    const current = groups.at(-1)
    if (current?.label === item.group) current.items.push(item)
    else groups.push({ label: item.group, items: [item] })
  }
  return groups
}
