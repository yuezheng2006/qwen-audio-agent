import { AGENT_EXAMPLES } from './agent-experience.js'

export default function ConversationSessionInspector({ gatewayReady, frontend, modelStatus, conversation, sessionId, speakerName, onExample }) {
  return (
    <aside className="session-inspector" aria-label="会话信息">
      <div className="inspector-heading">
        <span className="eyebrow">当前会话</span>
        <span className="inspector-state"><i className={gatewayReady ? 'ready' : ''} />{gatewayReady ? '网关已连接' : '网关连接中'}</span>
      </div>
      <section className="inspector-block">
        <small>实时前台</small>
        <strong>{frontend.label || '默认前台'}</strong>
        <span title={modelStatus.id || undefined}>{modelStatus.metadataStatus === 'current' ? (modelStatus.label || '当前语音栈') : '能力摘要不可用'}</span>
      </section>
      <section className="inspector-block">
        <small>对话声音</small>
        <strong>{speakerName || '默认音色'}</strong>
        <span>语音与文字共用当前会话</span>
      </section>
      {conversation.phase !== 'occupied' && <section className="inspector-block">
        <small>语音状态</small>
        <strong className={`inspector-conversation-state${conversation.phase === 'occupied' || conversation.phase === 'error' ? ' is-error' : ''}`}>{conversation.caption || conversation.chrome}</strong>
      </section>}
      <section className="inspector-block inspector-session-id">
        <small>会话 ID</small>
        <code title={sessionId}>{sessionId.slice(0, 8)}</code>
      </section>
      <details className="inspector-shortcuts">
        <summary>更多起步方式</summary>
        <div>
          {AGENT_EXAMPLES.slice(0, 3).map(example => <button key={example.id} type="button" onClick={() => onExample?.(example.text)}>
            <strong>{example.title}</strong><small>{example.detail}</small>
          </button>)}
        </div>
      </details>
      <div className="inspector-note">
        <p>声音负责交流，本地 Agent 执行任务。所选模型可能通过云端推理。</p>
      </div>
    </aside>
  )
}
