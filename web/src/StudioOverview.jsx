import { useMemo } from 'react'
import { Icon } from './ui/icons.jsx'
import { readSurfaceEnabled } from './surface-plugins.js'
import { HomeDestinationCard, HomeRecordCard, HomeSection } from './workspace/HomeSection.jsx'
import './studio-overview.css'

const DESTINATIONS = [
  { id: 'clone', view: 'clone', title: '声音克隆', detail: '录制或上传样本，创建专属音色。', icon: 'fingerprint', group: 'start' },
  { id: 'design', view: 'design', title: '声音设计', detail: '描述你想要的声音，生成新音色。', icon: 'wand', group: 'start' },
  { id: 'podcast', view: 'podcast', title: '播客工作室', detail: '编排多角色节目与章节内容。', icon: 'waveform', group: 'start' },
  { id: 'gallery', view: 'gallery', title: '声音库', detail: '浏览、试听并管理可用音色。', icon: 'books', group: 'more' },
  { id: 'transcribe', view: 'transcribe', title: '音频转录', detail: '将录音转为可编辑文本。', icon: 'file', group: 'more' },
  { id: 'idea-inbox', view: 'idea-inbox', title: '口述需求', detail: '把语音想法整理成需求卡。', icon: 'listLines', group: 'more' },
  { id: 'translate', view: 'translate', title: '实时翻译', detail: '识别语音并实时翻译。', icon: 'translate', group: 'more' },
  { id: 'singing', view: 'singing', title: '歌曲创作', detail: '从歌词与灵感生成歌曲。', icon: 'music', group: 'more' },
  { id: 'catalogue', view: 'catalogue', title: '模型与服务', detail: '配置本地模型和在线服务。', icon: 'faders', group: 'more' },
]

const QUICK_NARRATION = '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。'

function HomeWelcome({ onStartNarration }) {
  return (
    <header className="workspace-home-welcome">
      <div className="workspace-home-welcome-copy">
        <p className="workspace-home-eyebrow">聆界 · VOICE WORKSPACE</p>
        <h1>让每个想法，都有自己的声音。</h1>
        <p>创作音色、制作内容，或从一段录音开始新的工作流。</p>
        <button type="button" className="workspace-home-primary ui-structural-button" onClick={() => onStartNarration?.(QUICK_NARRATION)}>
          <Icon name="waveform" size={18} /><span>开始配音</span><span aria-hidden="true">↗</span>
        </button>
      </div>
      <div className="workspace-home-art" aria-hidden="true">
        <span className="workspace-home-art-orbit workspace-home-art-orbit-one" />
        <span className="workspace-home-art-orbit workspace-home-art-orbit-two" />
        <div className="workspace-home-wave">{Array.from({ length: 43 }, (_, index) => <i key={index} style={{ '--wave-height': `${16 + ((index * 37) % 74)}%` }} />)}</div>
        <span className="workspace-home-art-label">VOICE · CREATE · REPEAT</span>
      </div>
    </header>
  )
}

export default function StudioOverview({ open, onNavigate, onOpenConversation, onStartNarration, enabledSurfaces }) {
  const enabled = enabledSurfaces || readSurfaceEnabled()
  const groups = useMemo(() => [
    { id: 'start', label: '开始创作', entries: DESTINATIONS.filter(entry => entry.group === 'start' && enabled.has(entry.id)) },
    { id: 'more', label: '更多工作流', entries: DESTINATIONS.filter(entry => entry.group === 'more' && enabled.has(entry.id)) },
  ].filter(group => group.entries.length), [enabled])
  if (!open) return null

  return (
    <section className="studio-overview workspace-home" aria-label="首页">
      <HomeWelcome onStartNarration={onStartNarration} />
      <div className="workspace-home-destinations">
          {groups.map(group => <HomeSection key={group.id} title={group.label} className={`workspace-home-destination-section workspace-home-destination-section-${group.id}`}>
            <div className="workspace-home-grid">
              {group.entries.map(entry => <HomeDestinationCard key={entry.id} entry={entry} onOpen={() => onNavigate?.(entry.view)} />)}
            </div>
          </HomeSection>)}
      </div>
      <button type="button" className="workspace-home-conversation ui-structural-button" onClick={() => onOpenConversation?.()}>
        <span className="workspace-home-conversation-icon"><Icon name="chat" size={20} /></span>
        <span className="workspace-home-conversation-copy"><strong>想法不止于创作</strong><small>打开语音对话，随时交流、查询或继续推进任务。</small></span>
        <span className="workspace-home-conversation-action">打开语音对话 <span aria-hidden="true">→</span></span>
      </button>
    </section>
  )
}
