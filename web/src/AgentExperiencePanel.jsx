import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { AGENT_EXAMPLES, CONVERSATION_LIMITS, agentExperienceStatus } from './agent-experience.js'
import MemoryControlPanel from './MemoryControlPanel.jsx'
import { memoryCapabilityView } from './memory-capability.js'
import ConversationWelcome from './ConversationWelcome.jsx'
import './agent-experience.css'

export default function AgentExperiencePanel({
  gatewayReady,
  backend,
  voiceConnectionState,
  listening = false,
  speaking = false,
  memory,
  onExample,
  onTakeover,
  onOpenCatalogue,
}) {
  const status = agentExperienceStatus({ gatewayReady, backend, voiceConnectionState })
  const memoryStatus = memoryCapabilityView(memory, { gatewayReady })
  const [guideOpen, setGuideOpen] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const fillExample = text => {
    onExample?.(text)
    setGuideOpen(false)
  }
  return <section className="agent-experience" aria-label="聆界双 Agent 工作空间">
    <Dialog.Root open={guideOpen} onOpenChange={open => { setGuideOpen(open); if (!open) setMemoryOpen(false) }}>
      <ConversationWelcome
        gatewayReady={gatewayReady}
        voiceConnectionState={voiceConnectionState}
        listening={listening}
        speaking={speaking}
        onTakeover={onTakeover}
        guideTrigger={<Dialog.Trigger className="conversation-welcome-guide ui-structural-button">了解对话能力 <span aria-hidden="true">↗</span></Dialog.Trigger>}
      />
      <Dialog.Portal>
        <Dialog.Overlay className="conversation-settings-overlay" />
        <Dialog.Content className="conversation-settings-panel agent-guide-panel" onCloseAutoFocus={event => event.preventDefault()}>
          <div className="conversation-settings-heading">
            <Dialog.Title>对话说明</Dialog.Title>
            <Dialog.Description className="conversation-settings-sr">连接状态、示例与使用边界</Dialog.Description>
            <Dialog.Close aria-label="关闭对话说明">×</Dialog.Close>
          </div>
          <section className="header-settings-section">
            <label>连接</label>
            <div className="agent-experience-lines">
              <div className="agent-experience-line">
                <div><b>语音 Agent</b><span>{status.voice}</span></div>
              </div>
              <div className="agent-experience-line">
                <div><b>本地 AI Agent</b><span>{status.agent}</span></div>
              </div>
              <div className="agent-experience-line">
                <div><b>长期记忆</b><span>{memoryStatus.status}{memoryStatus.state === 'ready' ? ' · 可跨会话' : ''}</span></div>
              </div>
            </div>
          </section>
          <section className="header-settings-section">
            <label>试试这些</label>
            <div className="agent-experience-examples" role="region" aria-label="对话示例">
              {AGENT_EXAMPLES.map(example => (
                <button className="ui-structural-button" key={example.id} type="button" onClick={() => fillExample(example.text)}>
                  {example.title}
                </button>
              ))}
            </div>
          </section>
          <p className="agent-experience-limits">{CONVERSATION_LIMITS}</p>
          <div className="agent-guide-actions">
            <button type="button" aria-expanded={memoryOpen} onClick={() => setMemoryOpen(value => !value)}>查看记忆</button>
            {onOpenCatalogue && <button type="button" onClick={() => { setGuideOpen(false); onOpenCatalogue() }}>模型与配置</button>}
          </div>
          {memoryOpen && (
            <div className="agent-experience-memory" aria-label="已保存的记忆">
              <MemoryControlPanel compact active={memoryOpen} runtime={memory} />
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </section>
}
