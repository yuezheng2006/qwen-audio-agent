export default function ConversationWelcome({ gatewayReady, voiceConnectionState, listening, speaking, guideTrigger, onTakeover }) {
  const state = listening
    ? { label: '正在聆听', tone: 'active' }
    : speaking
      ? { label: 'Agent 正在回复', tone: 'active' }
      : voiceConnectionState === 'occupied'
        ? null
        : gatewayReady
          ? { label: '可以开始对话', tone: 'ready' }
          : { label: '正在连接 Gateway', tone: 'wait' }

  return (
    <div className="conversation-welcome">
      <header className="conversation-welcome-heading">
        <div className="conversation-welcome-overline">
          {state && <span className={`conversation-welcome-state ${state.tone}`}><i aria-hidden="true" />{state.label}</span>}
          {guideTrigger}
        </div>
        <h1>今天，想先聊点什么？</h1>
        <p>直接说话，或在下方输入文字。复杂任务会先确认范围，再由 Agent 帮你推进。</p>
      </header>
      {voiceConnectionState === 'occupied' && <div className="conversation-blocking-notice" role="alert">
        <span className="conversation-blocking-copy"><strong>语音入口正被其他窗口占用</strong><small>切换到此窗口后即可开始语音对话。</small></span>
        <button type="button" className="ui-structural-button" onClick={onTakeover}>切换到此窗口</button>
      </div>}
    </div>
  )
}
