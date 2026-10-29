import { Icon } from './ui/icons.jsx'
import { listSurfacePlugins, readSurfaceEnabled } from './surface-plugins.js'

export default function FocusSettings({ enabled, onToggle }) {
  const selection = enabled || readSurfaceEnabled()
  const plugins = listSurfacePlugins()
  return (
    <div className="settings-page">
      <p>能力都已接入。这里只决定导航和首页露出哪些入口；关掉的能力仍保留，需要时再打开。</p>
      <section className="settings-card" aria-label="聚焦">
        <h2>工作区</h2>
        {plugins.map(plugin => {
          const on = selection.has(plugin.id)
          return (
            <div className="settings-row" key={plugin.id}>
              <div>
                <strong><Icon name={plugin.icon} size={16} />{plugin.label}</strong>
                <small>{plugin.description}</small>
              </div>
              <button
                type="button"
                className="settings-switch"
                role="switch"
                aria-checked={on}
                aria-label={`${on ? '关闭' : '打开'}${plugin.label}`}
                onClick={() => onToggle(plugin.id, !on)}
              >
                <span />
              </button>
            </div>
          )
        })}
      </section>
    </div>
  )
}
