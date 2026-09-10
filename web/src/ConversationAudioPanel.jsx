import ConversationWaveform from './ConversationWaveform.jsx'
import { audioStageControls } from './audio-ui/visualizer.js'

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
}) {
  const chrome = status.chrome || status.phase
  const connectionAction = ['error', 'occupied', 'connecting'].includes(status.phase) || status.retry
  const { showStopPlayback } = audioStageControls({ outputActive, outputMuted })
  const showCaption = CAPTION_PHASES.has(status.phase) && status.label
  const inputLive = Boolean(microphoneEnabled)
  const outputLive = Boolean(outputActive && !outputMuted)
  return (
    <section className="conversation-audio" aria-label="语音连接与波形" data-phase={status.phase} data-chrome={chrome}>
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
      </div>
      {status.phase === 'error' && status.detail && <p className="conversation-audio-detail" role="alert">{status.detail}</p>}
    </section>
  )
}
