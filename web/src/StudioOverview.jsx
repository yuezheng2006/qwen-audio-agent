import { Icon } from './ui/icons.jsx'
import { readSurfaceEnabled } from './surface-plugins.js'
import './studio-overview.css'

const DAILY = [
  { id: 'gallery', view: 'gallery', title: '声音库', detail: '发现与试听，为作品找到合适的声音。', action: '打开声音库', icon: 'books' },
  { id: 'design', view: 'design', title: '声音设计', detail: '用文字描绘音色，创造一个新角色。', action: '打开声音设计', icon: 'wand' },
  { id: 'clone', view: 'clone', title: '声音克隆', detail: '录制或上传样本，留住熟悉的声音。', action: '打开声音克隆', icon: 'fingerprint' },
]

const TOOLS = [
  { id: 'podcast', view: 'podcast', title: '播客工作室', detail: '组织节目、配音与章节内容。', action: '打开播客', icon: 'waveform', group: '创作' },
  { id: 'transcribe', view: 'transcribe', title: '音频转录', detail: '把录音转成可编辑的文字。', action: '打开转录', icon: 'file', group: '处理' },
  { id: 'idea-inbox', view: 'idea-inbox', title: '口述需求', detail: '整理语音想法，区分待办和暂缓。', action: '整理口述需求', icon: 'notes', group: '处理' },
  { id: 'translate', view: 'translate', title: '实时翻译', detail: '在对话中识别并翻译语音。', action: '打开翻译', icon: 'translate', group: '处理' },
  { id: 'singing', view: 'singing', title: '歌曲创作', detail: '从歌词与灵感生成歌曲。', action: '打开歌曲', icon: 'music', group: '创作' },
  { id: 'catalogue', view: 'catalogue', title: '模型与服务', detail: '管理本地模型与在线服务。', action: '打开模型与配置', icon: 'faders', group: '设置' },
]

const QUICK_NARRATION = '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。'

export default function StudioOverview({ open, onNavigate, onOpenConversation, onStartNarration, enabledSurfaces }) {
  if (!open) return null
  const enabled = enabledSurfaces || readSurfaceEnabled()
  const daily = DAILY.filter(entry => enabled.has(entry.id))
  const tools = TOOLS.filter(entry => enabled.has(entry.id))
  return (
    <section className="studio-overview" aria-label="首页">
      <header className="overview-intro overview-stage">
        <div>
          <p className="overview-kicker">聆界 · 创作工作台</p>
          <h1>今天，想让什么被听见？</h1>
          <p>从一段文字开始，创作属于你的声音。</p>
        </div>
      </header>

      <div className="overview-board">
        <div className="overview-feature-beam">
          <section className="overview-feature-shell" aria-label="本地配音体验">
            <div className="overview-feature-copy">
            <p className="overview-feature-eyebrow">TEXT → VOICE</p>
            <h2>让文字，<br /><em>有声有色。</em></h2>
            <p className="overview-feature-description">写旁白、讲故事，或为灵感配上声音。选一款音色，让第一段作品从这里开始。</p>
            <button type="button" className="overview-feature-cta" aria-label="立即配一条旁白" onClick={() => onStartNarration?.(QUICK_NARRATION)}>
              <span>开始配音</span><span className="overview-feature-cta-icon" aria-hidden="true">↗</span>
            </button>
            </div>
            <div className="overview-sample-card" aria-label="示例旁白">
              <div className="overview-sample-topline"><span>灵感试稿</span><span>01 / 登鹳雀楼</span></div>
              <span className="overview-sample-quote" aria-hidden="true">“</span><p>白日依山尽，<br />黄河入海流。</p>
              <div className="overview-waveform" aria-hidden="true">{Array.from({ length: 34 }, (_, index) => <i key={index} style={{ '--wave-delay': `${index * -0.13}s`, '--wave-height': `${18 + ((index * 17) % 42)}%` }} />)}</div>
              <small>点击「开始配音」，将这段文稿带入工作台</small>
            </div>
          </section>
        </div>
        <aside className="overview-workflows" aria-label="工作流入口">
        {daily.length > 0 && <section className="overview-daily-wrap">
          <div className="overview-section-heading"><span>你的声音，从这里开始</span><small>选一个喜欢的，或创造一个独有的</small></div>
          <ul className="overview-daily" aria-label="准备音色">
          {daily.map(entry => (
            <li key={entry.id}>
              <button type="button" className="overview-daily-row ui-structural-button" aria-label={entry.action} onClick={() => onNavigate?.(entry.view)}>
                <span className="overview-card-icon"><Icon name={entry.icon} size={18} /></span>
                <span className="overview-card-content">
                  <span className="overview-card-title"><strong>{entry.title}</strong></span>
                  <p>{entry.detail}</p>
                </span>
                <span className="overview-card-arrow" aria-hidden="true">↗</span>
              </button>
            </li>
          ))}
          </ul>
        </section>}
        {tools.length > 0 && <nav className="overview-tool-groups" aria-label="工具分类">
          {['处理', '创作', '设置'].map(group => {
            const entries = tools.filter(entry => entry.group === group)
            if (!entries.length) return null
            return <section className="overview-tool-group" key={group}>
              <h2>{group}</h2>
              <ul className="overview-tools">
                {entries.map(entry => <li key={entry.id}>
                  <button type="button" className="overview-tool ui-structural-button" aria-label={entry.action} onClick={() => onNavigate?.(entry.view)}>
                    <span className="overview-tool-icon"><Icon name={entry.icon} size={18} /></span>
                    <span><strong>{entry.title}</strong><small>{entry.detail}</small></span>
                    <span className="overview-tool-arrow" aria-hidden="true">↗</span>
                  </button>
                </li>)}
              </ul>
            </section>
          })}
        </nav>}
        </aside>
      </div>

      <footer className="overview-footer">
      <div className="overview-proof" aria-label="本地配音特点">
        <span><strong>01</strong> 放入文稿</span>
        <span><strong>02</strong> 选择声音</span>
        <span><strong>03</strong> 生成并下载</span>

      </div>

      <button type="button" className="overview-conversation-link ui-structural-button" onClick={() => onOpenConversation?.()}>
        想和助手实时交流？打开语音对话 <span aria-hidden="true">→</span>
      </button>

      </footer>
    </section>
  )
}
