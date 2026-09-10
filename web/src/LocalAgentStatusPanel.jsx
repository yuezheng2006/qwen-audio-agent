import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { isNativeClient, startNativeGateway } from './desktop-bridge.js'
import { localAgentStatus } from './local-agent-status.js'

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
  return <section className="catalogue-panel">
    <header className="catalogue-panel-header"><strong>本地 Agent 连接</strong><button className="catalogue-refresh" disabled={busy} onClick={refresh}>{busy ? '检查中…' : '检查连接'}</button></header>
    {isNativeClient() && !health && <button type="button" className="voice-primary-btn" disabled={busy} onClick={start}>{busy ? '正在连接…' : '启动本机服务'}</button>}
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="environment-checks">
      <div className="environment-check"><div><strong>Gateway 服务</strong><small>连接语音界面与任务执行后台</small></div><span className={`catalogue-badge${health ? ' available' : ''}`}>{busy ? '检查中' : health ? '已连接' : '未连接'}</span></div>
      <div className="environment-check"><div><strong>{health?.backend?.label || '后台 Agent'}</strong><small>{health ? state.detail : '连接服务后读取实际状态，不根据模型库推断可用性。'}</small></div><span className={`catalogue-badge${health && state.ready ? ' available' : ''}`}>{health ? state.label : '未检查'}</span></div>
      {health?.frontendMcp && <div className="environment-check"><div><strong>MCP 工具</strong><small>登记数量不代表工具调用已经验证</small></div><span className="catalogue-badge">{health.frontendMcp.initialized === true ? `${Number(health.frontendMcp.tools) || 0} 个已登记` : '尚未初始化'}</span></div>}
    </div>
    <p className="environment-note">模型库负责选型；后台 Agent 使用现有 Gateway 配置接入。配置好对应程序与登录后，通过「对话」发起任务，并在任务卡查看执行结果和授权请求。</p>
    <p className="environment-note">在上方选择执行端和工作目录，保存后点击「重启本机服务」使配置生效。{configDirectory && <>配置目录：<code style={{ overflowWrap: 'anywhere' }}>{configDirectory}</code>。</>}连接检查不会执行工具；启动服务会按现有配置连接后台 Agent。</p>
  </section>
}
