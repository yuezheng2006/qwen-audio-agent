import { useEffect, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { AGENT_EXAMPLES, agentExperienceStatus } from './agent-experience.js'
import { CAPABILITY_ENTRIES } from './conversation-capability.js'
import './agent-experience.css'

export default function AgentExperiencePanel({
  gatewayReady,
  backend,
  voiceConnectionState,
  onExample,
  onOpenStudio,
  onOpenLibrary,
  onOpenDemos,
}) {
  const status = agentExperienceStatus({ gatewayReady, backend, voiceConnectionState })
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [memory, setMemory] = useState({ loading: false, items: [], error: '' })
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!memoryOpen) return undefined
    const controller = new AbortController()
    setMemory({ loading: true, items: [], error: '' })
    fetch(apiUrl('/api/memory?scope=all&limit=64'), { signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('暂时无法读取记忆，请检查服务后重试。'); return response.json() })
      .then(payload => {
        if (controller.signal.aborted) return
        if (!Array.isArray(payload.documents)) throw new Error('记忆响应格式异常。')
        setMemory({ loading: false, items: payload.documents, error: '' })
      })
      .catch(error => { if (!controller.signal.aborted) setMemory({ loading: false, items: [], error: error.message }) })
    return () => controller.abort()
  }, [memoryOpen, refresh])
  const openEntry = entry => {
    if (entry.view === 'memory') {
      setMemoryOpen(value => !value)
      return
    }
    if (entry.view === 'library') {
      onOpenLibrary?.()
      return
    }
    onOpenStudio?.(entry.view)
  }
  return <section className="agent-experience" aria-label="聆界双 Agent 工作空间">
    <div className="agent-experience-examples" role="region" aria-label="对话示例">
      {AGENT_EXAMPLES.map(example => (
        <button className="ui-structural-button" key={example.id} type="button" onClick={() => onExample(example.text)}>
          {example.title}
        </button>
      ))}
    </div>
    {onOpenDemos && <button type="button" className="voice-text-btn agent-demo-link" onClick={onOpenDemos}>样本与演示</button>}
    <nav className="agent-experience-links" aria-label="能力入口">
      {CAPABILITY_ENTRIES.map(entry => (
        <button
          key={entry.id}
          type="button"
          aria-expanded={entry.view === 'memory' ? memoryOpen : undefined}
          onClick={() => openEntry(entry)}
        >
          {entry.label}
        </button>
      ))}
    </nav>
    <details className="agent-connection-details">
      <summary>连接与能力</summary>
      <div className="agent-experience-lines">
        <div className="agent-experience-line">
          <div><b>语音 Agent</b><span>{status.voice}</span></div>
        </div>
        <div className="agent-experience-line">
          <div><b>本地 AI Agent</b><span>{status.agent}</span></div>
        </div>
      </div>
    </details>
    {memoryOpen && <div className="agent-experience-memory" aria-label="已保存的记忆">
      <div>
        <b>已保存的记忆</b>
        <button type="button" onClick={() => setRefresh(value => value + 1)} disabled={memory.loading}>刷新记忆</button>
      </div>
      <p>只读。</p>
      {memory.loading ? <p role="status">正在读取记忆…</p> : memory.error ? <p role="alert">{memory.error}</p> : memory.items.length ? <ul>{memory.items.map((item, index) => <li key={item.id || index}>{String(item.content || item.text || '内容为空')}</li>)}</ul> : <p>暂无已保存的记忆。</p>}
    </div>}
  </section>
}
