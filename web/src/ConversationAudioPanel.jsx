import { useEffect, useState } from 'react'
import ConversationWaveform from './ConversationWaveform.jsx'
import { audioStageControls, sampleRms } from './audio-ui/visualizer.js'
import LiveAvatarPanel from './LiveAvatarPanel.jsx'
import { avatarSessionOpen, avatarStatusMessage, showLiveAvatarEntry } from './realtime/avatar-state.js'
import { captureHint, formatElapsed } from './conversation-status.js'
import { Icon } from './ui/icons.jsx'
import { TiltPressButton } from './ui/index.js'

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
  const { showStopPlayback } = audioStageControls({ outputActive, outputMuted })
  const showCaption = CAPTION_PHASES.has(status.phase) && status.label
  const inputLive = Boolean(microphoneEnabled)
  const outputLive = Boolean(outputActive && !outputMuted)
  const avatarOpen = avatarSessionOpen(avatar)
  const showAvatar = showLiveAvatarEntry(avatar)
  const avatarMessage = showAvatar ? avatarStatusMessage(avatar) : ''
  const avatarTitle = !avatar?.available
    ? '数字人暂不可用'
    : avatarOpen
      ? '关闭数字人，结束本次付费或体验会话'
      : avatar.sandbox === false
        ? '开启数字人（按会话计费，口型可能不同步）'
        : '开启数字人（体验约 1 分钟，不计 LiveAvatar 额度）'
  const [elapsedMs, setElapsedMs] = useState(0)
  const [volume, setVolume] = useState(0)
  useEffect(() => {
    if (!inputLive) {
      setElapsedMs(0)
      return undefined
    }
    const started = Date.now()
    setElapsedMs(0)
    const timer = setInterval(() => setElapsedMs(Date.now() - started), 250)
    return () => clearInterval(timer)
  }, [inputLive])
  useEffect(() => {
    if (!inputLive) {
      setVolume(0)
      return undefined
    }
    const tick = () => setVolume(sampleRms(readSamples?.('input')))
    tick()
    const timer = setInterval(tick, 32)
    return () => clearInterval(timer)
  }, [inputLive, readSamples])
  const captureLabel = status.action || '开始说话'
  return (
    <section className="conversation-audio" aria-label="语音连接与波形" data-phase={status.phase} data-chrome={chrome}>
      {showAvatar && avatar?.room && <LiveAvatarPanel avatar={avatar} muted={avatarMuted || outputMuted} onReady={onAvatarReady} onStop={onStopAvatar} />}
      {showCaption && <strong className="conversation-caption" role="status">{status.label}</strong>}
      <div className="conversation-transport">
        <div className="conversation-metrics">
          <div className="conversation-metric">
            <span className="conversation-metric-label">时长</span>
            <strong>{formatElapsed(elapsedMs)}</strong>
          </div>
          <div className="conversation-metric">
            <span className="conversation-metric-label">音量</span>
            <div
              className="conversation-volume"
              role="meter"
              aria-label="输入音量"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(volume * 100)}
            >
              <i style={{ transform: `scaleX(${Math.max(0.04, volume)})` }} />
            </div>
          </div>
        </div>
        <div className="conversation-capture-control">
          <TiltPressButton
            className="ui-structural-button conversation-capture"
            aria-label={captureLabel}
            aria-pressed={inputLive}
            data-chrome={chrome}
            disabled={status.disabled}
            onClick={onAction}
          >
            <Icon name={inputLive || outputLive ? 'pause' : 'mic'} size={24} />
          </TiltPressButton>
          <span className="conversation-capture-hint">{captureHint(status)}</span>
          <div className="conversation-capture-actions">
            {showStopPlayback && (
              <button type="button" onClick={onStopPlayback || onAction}>停止播报</button>
            )}
            {showAvatar && <button
              type="button"
              className="live-avatar-toggle"
              aria-pressed={Boolean(avatarOpen)}
              disabled={!avatar.available || avatar.state === 'stopping' || (!avatarOpen && ['connecting', 'occupied', 'error'].includes(status.phase))}
              title={avatarTitle}
              onClick={() => avatarOpen ? onStopAvatar() : onStartAvatar()}
            >{avatarOpen ? '关闭数字人' : '数字人'}</button>}
          </div>
        </div>
        <div className="conversation-spectrum">
          <div className="conversation-spectrum-heading">
            <span className="conversation-metric-label">频谱</span>
            <span className="conversation-spectrum-meta">PCM · 16 kHz</span>
          </div>
          <div className="conversation-stage-bars">
            <ConversationWaveform channel="input" active={inputLive} readSamples={readSamples} />
            <ConversationWaveform
              channel="output"
              active={outputLive}
              processing={Boolean(waitingForReply && !outputLive)}
              readSamples={readSamples}
            />
          </div>
        </div>
      </div>
      {avatarMessage && <p className="conversation-audio-detail" role="status">{avatarMessage}</p>}
      {status.phase === 'error' && status.detail && <p className="conversation-audio-detail" role="alert">{status.detail}</p>}
    </section>
  )
}
