import ConversationWaveform from './ConversationWaveform.jsx'
import { audioStageControls } from './audio-ui/visualizer.js'
import LiveAvatarPanel from './LiveAvatarPanel.jsx'
import { avatarSessionOpen, avatarStatusMessage } from './realtime/avatar-state.js'

const CAPTION_PHASES = new Set(['error', 'occupied', 'connecting'])

export default function ConversationAudioPanel({
  status,
  microphoneReady,
  microphoneEnabled = microphoneReady,
  outputActive = status.chrome === 'speaking' || status.phase === 'speaking',
  outputMuted = false,
  waitingForReply = status.chrome === 'thinking' || status.phase === 'thinking',
  readSamples,
  onAction,
  onStopPlayback,
  avatar,
  avatarMuted = false,
  onStartAvatar,
  onStopAvatar,
  onAvatarReady,
}) {
  const chrome = status.chrome || status.phase
  const connectionAction = ['error', 'occupied', 'connecting'].includes(status.phase) || status.retry
  const { showStopPlayback } = audioStageControls({ outputActive, outputMuted })
  const showCaption = CAPTION_PHASES.has(status.phase) && status.label
  const inputLive = Boolean(microphoneEnabled)
  const outputLive = Boolean(outputActive && !outputMuted)
  const avatarOpen = avatarSessionOpen(avatar)
  const avatarMessage = avatar && avatarStatusMessage(avatar)
  const avatarTitle = !avatar?.available
    ? '数字人暂不可用'
    : avatarOpen
      ? '关闭数字人，结束本次付费或体验会话'
      : avatar.sandbox === false
        ? '开启数字人（按会话计费，口型可能不同步）'
        : '开启数字人（体验约 1 分钟，不计 LiveAvatar 额度）'
  return (
    <section className="conversation-audio" aria-label="语音连接与波形" data-phase={status.phase} data-chrome={chrome}>
      {avatar?.room && <LiveAvatarPanel avatar={avatar} muted={avatarMuted || outputMuted} onReady={onAvatarReady} onStop={onStopAvatar} />}
      <div className="conversation-stage">
        {showCaption && <strong className="conversation-caption" role="status">{status.label}</strong>}
        <div className="conversation-stage-bars">
          <ConversationWaveform channel="input" active={inputLive} readSamples={readSamples} />
          <ConversationWaveform
            channel="output"
            active={outputLive}
            processing={Boolean(waitingForReply && !outputLive)}
            readSamples={readSamples}
          />
        </div>
        {showStopPlayback && (
          <button type="button" onClick={onStopPlayback || onAction}>停止播报</button>
        )}
        {connectionAction && (
          <button type="button" className="conversation-connection-action" disabled={status.disabled} onClick={onAction}>
            {status.action}
          </button>
        )}
        {avatar && <button
          type="button"
          className="live-avatar-toggle"
          aria-pressed={Boolean(avatarOpen)}
          disabled={!avatar.available || avatar.state === 'stopping' || (!avatarOpen && ['connecting', 'occupied', 'error'].includes(status.phase))}
          title={avatarTitle}
          onClick={() => avatarOpen ? onStopAvatar() : onStartAvatar()}
        >{avatarOpen ? '关闭数字人' : '数字人'}</button>}
      </div>
      {avatarMessage && <p className="conversation-audio-detail" role="status">{avatarMessage}</p>}
      {status.phase === 'error' && status.detail && <p className="conversation-audio-detail" role="alert">{status.detail}</p>}
    </section>
  )
}
