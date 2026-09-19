import { Icon } from './ui/icons.jsx'
import { agentIconName, scannedAgentRoster } from './local-agent-roster.js'

function rowStatus({ item, running, installed }) {
  if (running) return '当前'
  if (item.id === 'none') return ''
  if (installed) return '已安装'
  return '未检测到'
}

function AgentRow({ item, selected, running, busy, onSelect }) {
  const status = rowStatus({ item, running, installed: item.installed })
  return (
    <button
      type="button"
      role="radio"
      aria-label={item.label}
      aria-checked={selected}
      className="ui-structural-button settings-agent-row"
      disabled={busy}
      onClick={() => onSelect(item.id)}
    >
      <Icon name={agentIconName(item.id)} size={20} />
      <strong>{item.label}</strong>
      {status ? (
        <span className={`catalogue-badge${running ? ' available' : ''}`}>
          {status}
        </span>
      ) : <span />}
      {selected ? <Icon name="checkCircle" size={16} className="settings-agent-check" /> : <span />}
    </button>
  )
}

export default function LocalAgentRoster({
  value,
  runningProtocol,
  busy,
  scanning,
  backends,
  onSelect,
}) {
  const roster = scannedAgentRoster({ protocol: value, backends })
  return (
    <div className="settings-agent-table" role="radiogroup" aria-label="本地 Agent">
      {scanning && <p>正在扫描本机运行时…</p>}
      {!scanning && !roster.installed.length && !roster.current.length && (
        <p>未扫描到已安装的运行时。</p>
      )}
      {roster.installed.length > 0 && (
        <section className="settings-agent-group">
          <h3>已安装</h3>
          {roster.installed.map(item => (
            <AgentRow
              key={item.id}
              item={item}
              selected={value === item.id}
              running={runningProtocol === item.id}
              busy={busy || scanning}
              onSelect={onSelect}
            />
          ))}
        </section>
      )}
      {roster.current.length > 0 && !scanning && (
        <section className="settings-agent-group">
          <h3>当前未检测到</h3>
          {roster.current.map(item => (
            <AgentRow
              key={item.id}
              item={item}
              selected={value === item.id}
              running={runningProtocol === item.id}
              busy={busy || scanning}
              onSelect={onSelect}
            />
          ))}
        </section>
      )}
      <section className="settings-agent-group">
        <AgentRow
          item={roster.none}
          selected={value === 'none'}
          running={runningProtocol === 'none'}
          busy={busy || scanning}
          onSelect={onSelect}
        />
      </section>
    </div>
  )
}
