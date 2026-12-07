import { useEffect, useState } from 'react'
import ConversationWaveform from './ConversationWaveform.jsx'
import { audioStageControls, headerMicAgentState, sampleRms } from './audio-ui/visualizer.js'
import AudioOrb from './audio-ui/AudioOrb.jsx'
import VoiceGlow from './audio-ui/VoiceGlow.jsx'
import LiveAvatarPanel from './LiveAvatarPanel.jsx'
import MockDigitalHumanStage from './MockDigitalHumanStage.jsx'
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
  subscribeOutputPcm,
  onAction,
  onHangup,
  onStopPlayback,
  transcriptOpen = true,
  onToggleTranscript,
  blockingNoticeInWelcome = false,
  avatar,
  digitalHumanMock = false,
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
  const inCall = inputLive || outputLive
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
    if (!inCall) {
      setVolume(0)
      return undefined
    }
    const tick = () => setVolume(sampleRms(readSamples?.(outputLive ? 'output' : 'input')))
    tick()
    const timer = setInterval(tick, 32)
    return () => clearInterval(timer)
  }, [inCall, outputLive, readSamples])
  const captureLabel = status.action || '开始说话'
  const hint = captureHint(status)
  const hangup = () => {
    if (onHangup) onHangup()
    else onAction?.()
  }
  return (
    <section className="conversation-audio" aria-label="语音连接与波形" data-phase={status.phase} data-chrome={chrome}>
      {showAvatar && avatar?.room && <LiveAvatarPanel avatar={avatar} muted={avatarMuted || outputMuted} onReady={onAvatarReady} onStop={onStopAvatar} />}
      <VoiceGlow
        className="voice-glow conversation-voice-glow"
        level={inCall ? Math.max(volume, inputLive ? 0.16 : 0.08) : 0.07}
        processing={Boolean(waitingForReply)}
        active
      />
      {inCall && (
        <p className="conversation-call-timer" aria-label="通话时长">{formatElapsed(elapsedMs)}</p>
      )}
      <div className={`conversation-call-hero${digitalHumanMock ? ' has-mock-avatar' : ''}`}>
        {digitalHumanMock && (
          <MockDigitalHumanStage subscribeOutputPcm={subscribeOutputPcm} />
        )}
        <AudioOrb
          className="conversation-call-orb"
          size={160}
          state={headerMicAgentState(chrome)}
          getVolume={() => volume}
        />
      </div>
      {status.takeover && !blockingNoticeInWelcome && <div className="conversation-blocking-notice conversation-blocking-notice-stage" role="alert">
        <span className="conversation-blocking-copy"><strong>语音入口正被其他窗口占用</strong><small>切换到此窗口后即可继续使用语音。</small></span>
        <button type="button" className="ui-structural-button" onClick={onAction}>切换到此窗口</button>
      </div>}
      <div className="conversation-call-dock">
        <button
          type="button"
          className="conversation-call-btn conversation-call-hangup ui-structural-button"
          aria-label="结束通话"
          disabled={!inCall || status.disabled}
          onClick={hangup}
        >
          <Icon name="x" size={20} />
        </button>
        <button
          type="button"
          className="conversation-call-btn ui-structural-button"
          aria-label="对话记录"
          aria-pressed={Boolean(transcriptOpen)}
          onClick={() => onToggleTranscript?.()}
        >
          <Icon name="listLines" size={20} />
        </button>
        {!status.takeover && <p className="conversation-call-status conversation-capture-hint" role="status">
          {chrome === 'listening' && !showCaption && (
            <span className="conversation-call-dots" aria-hidden="true">
              <i /><i /><i />
            </span>
          )}
          <strong>{showCaption ? status.label : hint}</strong>
        </p>}
        {showAvatar && <button
          type="button"
          className="conversation-call-btn live-avatar-toggle ui-structural-button"
          aria-label={avatarOpen ? '关闭数字人' : '数字人'}
          aria-pressed={Boolean(avatarOpen)}
          disabled={!showAvatar || !avatar?.available || avatar.state === 'stopping' || (!avatarOpen && ['connecting', 'occupied', 'error'].includes(status.phase))}
          title={showAvatar ? avatarTitle : '数字人暂不可用'}
          onClick={() => {
            if (!showAvatar) return
            if (avatarOpen) onStopAvatar()
            else onStartAvatar()
          }}
        >
          <Icon name="camera" size={20} />
        </button>}
        {!status.takeover && <TiltPressButton
          className="ui-structural-button conversation-capture conversation-call-btn"
          aria-label={status.takeover ? '麦克风' : captureLabel}
          aria-pressed={inputLive}
          data-chrome={chrome}
          disabled={status.disabled}
          maxTilt={0}
          onClick={onAction}
        >
          <Icon name={inputLive ? 'mic' : 'micOff'} size={20} />
        </TiltPressButton>}
      </div>
      {showStopPlayback && (
        <div className="conversation-capture-actions">
          <button type="button" onClick={onStopPlayback || onAction}>停止播报</button>
        </div>
      )}
      <div className="conversation-stage-bars conversation-call-meters">
        <ConversationWaveform channel="input" active={inputLive} readSamples={readSamples} />
        <ConversationWaveform
          channel="output"
          active={outputLive}
          processing={Boolean(waitingForReply && !outputLive)}
          readSamples={readSamples}
        />
      </div>
      {avatarMessage && <p className="conversation-audio-detail" role="status">{avatarMessage}</p>}
      {status.phase === 'error' && status.detail && <p className="conversation-audio-detail" role="alert">{status.detail}</p>}
      {status.phase === 'occupied' && !status.takeover && status.detail && <p className="conversation-audio-detail" role="status">{status.detail}</p>}
    </section>
  )
}
