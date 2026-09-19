import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { isNativeClient, startNativeGateway } from './desktop-bridge.js'
import { Icon } from './ui/icons.jsx'
import { localAgentStatus } from './local-agent-status.js'
import { agentIconName } from './local-agent-roster.js'

export default function LocalAgentStatusPanel({ configDirectory, healthRevision }) {
  const [health, setHealth] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const request = useRef(null)
  const refresh = async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const timer = setTimeout(() => controller.abort(), 10000)
    setBusy(true); setError(''); setHealth(null)
    try {
      const response = await fetch(apiUrl('health'), { cache: 'no-store', signal: controller.signal })
      if (!response.ok) throw new Error(`服务检查失败（${response.status}）`)
      const payload = await response.json()
      if (payload.ok !== true) throw new Error('Gateway 未报告就绪')
      if (request.current === controller) setHealth(payload)
    } catch (reason) {
      if (request.current === controller) setError(reason.name === 'AbortError' ? '连接检查超时，请确认本机服务已启动。' : '无法连接服务，请检查本机 Gateway 后重试。')
    } finally {
      clearTimeout(timer)
      if (request.current === controller) setBusy(false)
    }
  }
  useEffect(() => {
    refresh()
    return () => { request.current?.abort(); request.current = null }
  }, [healthRevision])
  const start = async () => {
    setBusy(true); setError('')
    try {
      const result = await startNativeGateway()
      if (!result?.ok) throw new Error('本机服务未能启动，请检查运行环境和后台 Agent 配置后重试。')
      await refresh()
    } catch (reason) { setError(reason.message || '本机服务启动失败，请重试。') }
    finally { setBusy(false) }
  }
  const state = localAgentStatus(health)
  return <section className="settings-card">
    <header className="settings-card-toolbar">
      <strong>当前连接</strong>
      <button className="catalogue-refresh" type="button" disabled={busy} onClick={refresh}>
        <Icon name="refresh" size={14} /> {busy ? '检查中…' : '检查连接'}
      </button>
    </header>
    {isNativeClient() && !health && <button type="button" className="voice-primary-btn" disabled={busy} onClick={start}>{busy ? '正在连接…' : '启动本机服务'}</button>}
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="environment-checks">
      <div className="environment-check"><strong><Icon name="cpu" size={16} /> Gateway</strong><span className={`catalogue-badge${health ? ' available' : ''}`}>{busy ? '检查中' : health ? '已连接' : '未连接'}</span></div>
      <div className="environment-check"><strong><Icon name={agentIconName(health?.backend?.protocol)} size={16} /> 当前执行端</strong><span className={`catalogue-badge${health && state.ready ? ' available' : ''}`}>{health ? `${health?.backend?.label || '未选择'} · ${state.label}` : '未检查'}</span></div>
      {health?.frontendMcp && <div className="environment-check"><strong><Icon name="plugs" size={16} /> MCP</strong><span className="catalogue-badge">{health.frontendMcp.initialized === true ? `${Number(health.frontendMcp.tools) || 0} 个已登记` : '尚未初始化'}</span></div>}
    </div>
    {configDirectory ? <p className="settings-code">{configDirectory}</p> : null}
  </section>
}
