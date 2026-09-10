/** App left rail. Home is the only start-here landing; verticals are named tools. */
export const APP_RAIL_CORE = [
  { id: 'home', label: '首页', view: 'overview' },
  { id: 'conversation', label: '对话', view: null },
]

export const APP_RAIL_VERTICALS = [
  { id: 'launchpad', label: '合成', view: 'launchpad' },
  { id: 'gallery', label: '声音库', view: 'gallery' },
  { id: 'design', label: '声音设计', view: 'design' },
  { id: 'clone', label: '声音克隆', view: 'clone' },
  { id: 'stories', label: '故事', view: 'stories' },
  { id: 'reading', label: '有声读物', view: 'reading' },
  { id: 'transcribe', label: '转录', view: 'transcribe' },
  { id: 'singing', label: '歌曲', view: 'singing' },
  { id: 'dub', label: '视频配音', view: 'dub' },
]

export const APP_RAIL_FOOTER = [
  { id: 'library', label: '资料', view: null },
  { id: 'settings', label: '设置', view: null },
]

export function railItemIsActive(id, { showVoiceStudio, showDomainLibrary, showSettings, studioView }) {
  if (id === 'conversation') return !showVoiceStudio && !showDomainLibrary && !showSettings
  if (id === 'library') return showDomainLibrary
  if (id === 'settings') return showSettings
  if (id === 'home') return showVoiceStudio && studioView === 'overview'
  return showVoiceStudio && studioView === id
}
