/** Settings information architecture. Pane 2 is grouped; pane 3 swaps by id. */

export const DEFAULT_SETTINGS_PAGE = 'appearance'

export const SETTINGS_GROUPS = [
  {
    id: 'general',
    label: '一般',
    items: [
      {
        id: 'appearance',
        label: '外观',
        icon: 'palette',
        keywords: ['主题', '语言', '字体', '密度', '深色', '浅色', '简体中文', 'theme', 'language'],
      },
      {
        id: 'focus',
        label: '聚焦',
        icon: 'focus',
        keywords: ['插件', '入口', '工作区', '显示', '能力'],
      },
      {
        id: 'memory',
        label: '记忆',
        icon: 'bookmark',
        keywords: ['记忆', '忘记', '偏好', '语义召回', 'Evermind', 'EverOS', '导出', '导入', '备份', 'USER.md', 'MEMORY.md', 'memory'],
      },
    ],
  },
  {
    id: 'voice',
    label: '语音和引擎',
    items: [
      { id: 'models', label: '模型中心', icon: 'layers', keywords: ['本地模型', '下载', '安装', '运行时', 'GGUF', 'Kokoro', 'IndexTTS', 'Qwen3', 'OmniVoice', 'VoxCPM', 'Ming', 'Ming-3.0', 'Drama 3', 'SGLang-Omni', 'TensorFold', 'Qwen Audio 3.1', '模型与配置'] },
      {
        id: 'voices',
        label: '默认对话音色',
        icon: 'audio',
        keywords: ['音色', '声音库', 'voice'],
      },
      {
        id: 'connection',
        label: '模型与连接',
        icon: 'layers',
        keywords: ['级联', '实时', 'cascade', 'realtime', '前台', '歌曲', '字幕', 'minicpm', 'speech-to-speech', '面壁', 'ACE-Step', 'Seed-VC', 'Mureka', 'MiniMax', 'Ming', 'Drama 3', 'SGLang-Omni', 'TensorFold', 'Qwen Audio 3.1', '地址', '区域'],
      },
      {
        id: 'audio',
        label: '音频设备',
        icon: 'headphones',
        keywords: ['麦克风', '扬声器', '输入', '输出', '设备'],
      },
      {
        id: 'agent',
        label: '本地 Agent',
        icon: 'bot',
        keywords: ['claude', 'codex', 'cursor', 'opencode', 'qwen', 'kimi', 'minimax', 'deepseek', 'hermes', 'acp', '工作目录', '执行端', '技能', '扫描'],
      },
      {
        id: 'keys',
        label: '账号与密钥',
        icon: 'key',
        keywords: ['api', '密钥', '百炼', 'dashscope', 'openai', 'stepfun', 'gemini', 'liveavatar', '账号', '申请', '开通', '待检测', '已配置', 'minicpm', 'speech-to-speech', '面壁', '本机实时', 'Fish', 'Fish Audio', 'MiniMax', 'Mureka', 'ACE-Step', 'ListenHub', '通义', 'Qwen', 'Google'],
      },
    ],
  },
  {
    id: 'system',
    label: '系统',
    items: [
      {
        id: 'check',
        label: '检查',
        icon: 'check',
        keywords: ['能力', '依赖', '本机', '服务', '就绪', 'ffmpeg', '引导', '欢迎', '首次', 'onboarding'],
      },
      {
        id: 'resources',
        label: '本机资源',
        icon: 'storage',
        keywords: ['文件', '目录', '文件夹', '授权', '只读', '撤销'],
      },
      {
        id: 'permissions',
        label: '权限',
        icon: 'shield',
        keywords: ['麦克风', '隐私', '系统设置'],
      },
      {
        id: 'storage',
        label: '存储',
        icon: 'storage',
        keywords: ['配置目录', 'qwaudio', '数据'],
      },
      {
        id: 'network',
        label: '网络',
        icon: 'network',
        keywords: ['gateway', '本机服务', '端口'],
      },
    ],
  },
  {
    id: 'application',
    label: '应用程序',
    items: [
      {
        id: 'updates',
        label: '更新',
        icon: 'refresh',
        keywords: ['版本', '检查更新', 'updater'],
      },
      {
        id: 'privacy',
        label: '隐私',
        icon: 'lock',
        keywords: ['遥测', '数据', '密钥'],
      },
      {
        id: 'logs',
        label: '日志',
        icon: 'scroll',
        keywords: ['gateway.log', '诊断'],
      },
      {
        id: 'about',
        label: '关于',
        icon: 'info',
        keywords: ['lingora', '聆界', '版本', 'client_info'],
      },
    ],
  },
]

export function flattenSettingsItems(groups = SETTINGS_GROUPS) {
  return groups.flatMap(group => group.items)
}

export function filterSettingsGroups(query, groups = SETTINGS_GROUPS) {
  const needle = String(query || '').trim().toLowerCase()
  if (!needle) return groups
  return groups
    .map(group => ({
      ...group,
      items: group.items
        .map(item => {
        const haystack = [group.label, item.label, ...(item.keywords || [])].join(' ').toLowerCase()
        if (!haystack.includes(needle)) return null
        const exactKeyword = (item.keywords || []).some(keyword => String(keyword).toLowerCase() === needle)
        const exactLabel = String(item.label).toLowerCase() === needle
        const credentialMatch = item.id === 'keys' && exactKeyword
        return { item, score: credentialMatch ? 4 : exactKeyword ? 3 : exactLabel ? 2 : 1 }
      })
        .filter(Boolean)
        .sort((left, right) => right.score - left.score)
        .map(({ item }) => item),
    }))
    .filter(group => group.items.length)
}

export function adjacentSettingsId(items, currentId, delta) {
  if (!Array.isArray(items) || !items.length) return currentId
  const index = items.findIndex(item => item.id === currentId)
  if (index < 0) return items[0].id
  const next = Math.min(items.length - 1, Math.max(0, index + delta))
  return items[next].id
}

export function settingsSearchShortcut(platform = globalThis.navigator?.platform) {
  return /Mac|iPhone|iPad/i.test(String(platform || '')) ? '⌘K' : 'Ctrl+K'
}
