import { useState } from 'react'
import { AGENT_EXAMPLES, agentExperienceStatus } from './agent-experience.js'
import { CAPABILITY_ENTRIES } from './conversation-capability.js'
import MemoryControlPanel from './MemoryControlPanel.jsx'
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
    <p className="agent-experience-limits">打断可用不等于已验收全双工。口头「记住了」以记忆列表为准。供应商可能留存音频。</p>
    {memoryOpen && (
      <div className="agent-experience-memory" aria-label="已保存的记忆">
        <MemoryControlPanel compact active={memoryOpen} />
      </div>
    )}
  </section>
}
