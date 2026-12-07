/** App left rail. Home is the only start-here landing; verticals are named tools. */
export const APP_RAIL_CORE = [
  { id: 'home', label: '首页', view: 'overview' },
  { id: 'conversation', label: '对话', view: null },
]

export const APP_RAIL_VERTICALS = [
  { id: 'podcast', label: '播客', view: 'podcast' },
  { id: 'gallery', label: '声音库', view: 'gallery' },
  { id: 'design', label: '声音设计', view: 'design' },
  { id: 'clone', label: '声音克隆', view: 'clone' },
  { id: 'transcribe', label: '转录', view: 'transcribe' },
  { id: 'idea-inbox', label: '口述需求', view: 'idea-inbox' },
  { id: 'translate', label: '翻译', view: 'translate' },
  { id: 'singing', label: '歌曲', view: 'singing' },
  { id: 'catalogue', label: '模型与配置', view: 'catalogue' },
]

export const APP_RAIL_FOOTER = [
  { id: 'library', label: '资料', view: null },
  { id: 'settings', label: '设置', view: null },
]

export function conversationMicChromeVisible({
  showVoiceStudio,
  showDomainLibrary,
  showSettings,
} = {}) {
  return !showVoiceStudio && !showDomainLibrary && !showSettings
}

export function railItemIsActive(id, { showVoiceStudio, showDomainLibrary, showSettings, studioView }) {
  if (id === 'conversation') return conversationMicChromeVisible({
    showVoiceStudio,
    showDomainLibrary,
    showSettings,
  })
  if (id === 'library') return showDomainLibrary
  if (id === 'settings') return showSettings
  if (id === 'home') return showVoiceStudio && studioView === 'overview'
  if (id === 'transcribe') return showVoiceStudio && (studioView === 'transcribe' || studioView === 'dub')
  return showVoiceStudio && studioView === id
}
