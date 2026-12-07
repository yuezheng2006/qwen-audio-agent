import {
  APP_RAIL_CORE,
  APP_RAIL_FOOTER,
  APP_RAIL_VERTICALS,
  railItemIsActive,
} from '../app-rail.js'
import { Icon } from '../ui/icons.jsx'

const GROUPS = [
  { label: '声音', ids: ['clone', 'design', 'gallery'] },
  { label: '故事', ids: ['podcast'] },
  { label: '配音与处理', ids: ['transcribe', 'translate', 'singing'] },
  { label: '工具', ids: ['idea-inbox', 'catalogue', 'library'] },
]

const ICONS = {
  home: 'home',
  conversation: 'chat',
  podcast: 'waveform',
  gallery: 'books',
  design: 'wand',
  clone: 'fingerprint',
  transcribe: 'file',
  'idea-inbox': 'listLines',
  translate: 'translate',
  singing: 'music',
  catalogue: 'faders',
  library: 'list',
  settings: 'gear',
}

function NavigationItem({ item, workspaceState, onNavigate, compact = false }) {
  const active = railItemIsActive(item.id, workspaceState)
  return (
    <button
      key={item.id}
      type="button"
      className={`rail-item${item.id === 'settings' ? ' rail-settings' : ''}${compact ? ' rail-compact' : ''}${active ? ' active' : ''}`}
      aria-label={item.label}
      title={item.label}
      aria-current={active ? 'page' : undefined}
      onClick={() => onNavigate(item.id, item.view)}
    >
      <Icon name={ICONS[item.id]} size={20} />
      <span>{item.label}</span>
    </button>
  )
}

/** Shared VoiceStudio-style navigation shell for all Lingora workspaces. */
export default function WorkspaceSidebar({
  enabledSurfaces,
  workspaceState,
  onNavigate,
  healthValidated,
  backendLabel,
}) {
  const verticals = APP_RAIL_VERTICALS.filter(item => enabledSurfaces.has(item.id))
  const footerItems = APP_RAIL_FOOTER.filter(item => item.id === 'settings' || enabledSurfaces.has(item.id))
  const itemMap = new Map([...verticals, ...footerItems].map(item => [item.id, item]))

  return (
    <aside className="app-rail workspace-sidebar" aria-label="工作区">
      <nav className="rail-nav" aria-label="工作区导航">
        <div className="rail-group">
          <div className="rail-kicker">工作区</div>
          {APP_RAIL_CORE.map(item => <NavigationItem key={item.id} item={item} workspaceState={workspaceState} onNavigate={onNavigate} />)}
        </div>
        {GROUPS.map(group => {
          const items = group.ids.map(id => itemMap.get(id)).filter(Boolean)
          if (!items.length) return null
          return (
            <div className="rail-group" key={group.label}>
              <div className="rail-kicker">{group.label}</div>
              {items.map(item => <NavigationItem key={item.id} item={item} workspaceState={workspaceState} onNavigate={onNavigate} />)}
            </div>
          )
        })}
      </nav>
      <div className="rail-end">
        {footerItems.filter(item => item.id === 'settings').map(item => <NavigationItem key={item.id} item={item} workspaceState={workspaceState} onNavigate={onNavigate} />)}
      </div>
      <div className="rail-footer">
        <span
          className={`rail-health${healthValidated ? ' ready' : ''}`}
          aria-label={healthValidated ? '本地已连接' : '正在连接'}
          title={backendLabel || '本地 Agent'}
        />
        <div className="rail-footer-copy">
          <strong>{healthValidated ? 'Gateway 已连接' : 'Gateway 连接中'}</strong>
          <small>{backendLabel || '本地 Agent'}</small>
        </div>
      </div>
    </aside>
  )
}
