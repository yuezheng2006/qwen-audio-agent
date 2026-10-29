import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ChevronDown, Play } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import {
  conversationVoiceChoices,
  currentVoiceSummary,
  mergeVoiceProfilePayload,
  providerOptions,
  speakerIdentityLabel,
  voiceChoiceSelected,
} from './header-voice-state.js'
import VoiceAvatar, { showVoiceAvatar } from './VoiceAvatar.jsx'
import VoiceSwitchConfirm from './VoiceSwitchConfirm.jsx'
import { friendlyVoiceName } from './voice-gallery.js'
import { modelCapabilitySummary } from './conversation-capability.js'
import { headerSessionVoice } from './audio-ui/visualizer.js'
import WaveformPlayer from './audio-ui/WaveformPlayer.jsx'

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return payload
}

export default function ConversationHeaderControls({
  refreshKey,
  providers,
  selected,
  runtime,
  model,
  backend,
  gatewayReady,
  providerNotice,
  onSelectProvider,
  onVoiceSelected,
  onSpeakerIdentity,
}) {
  const [open, setOpen] = useState(false)
  const [voiceData, setVoiceData] = useState({ profiles: [], active: {} })
  const [voiceError, setVoiceError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState({ loading: false, url: '', error: '' })
  const [pendingVoice, setPendingVoice] = useState(null)
  const cachedUrl = useRef('')
  const previewAbort = useRef(null)
  const confirmedActive = useRef(null)
  const choice = providerOptions(providers, selected, runtime?.realtimeProvider)
  const voice = currentVoiceSummary({
    active: voiceData.active,
    profiles: voiceData.profiles,
    runtime: voiceError ? {} : runtime,
    provider: selected || runtime?.realtimeProvider,
  })
  const voices = conversationVoiceChoices(voiceData.profiles)
  const activeVoice = {
    voice: voiceData.active?.voice || voice.id,
    provider: voiceData.active?.provider || voice.provider,
  }
  const routeMatchesRuntime = choice.effectiveSelected === runtime?.realtimeProvider
  const selectedProvider = providers?.find(item => item.key === choice.effectiveSelected)
  const displayedModel = selectedProvider?.model || (routeMatchesRuntime ? model.id : '')
  const modeLabel = choice.options.find(option => option.value === choice.effectiveSelected)?.label || '语音设置'
  const capability = modelCapabilitySummary(model, { gatewayReady, routeMatchesRuntime })
  const sessionVoice = headerSessionVoice({ label: voice.label })
  const engineId = displayedModel || capability.modelId
  const cascade = choice.effectiveSelected === 'cascade'
  const triggerTitle = [voice.label, modeLabel, voice.id && voice.label === '自定义音色' ? voice.id : '']
    .filter(Boolean)
    .join(' · ')
  useEffect(() => {
    const abort = new AbortController()
    fetch(apiUrl('voice/profiles'), { signal: abort.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('暂时无法读取音色')
      return response.json()
    }).then(data => {
      if (!abort.signal.aborted) {
        const confirmed = confirmedActive.current
        setVoiceData(mergeVoiceProfilePayload(data, confirmed))
        if (confirmed && data.active?.voice === confirmed.voice && (!confirmed.provider || data.active?.provider === confirmed.provider)) {
          confirmedActive.current = null
        }
        setVoiceError('')
      }
    }).catch(error => {
      if (!abort.signal.aborted) {
        setVoiceData({ profiles: [], active: {} })
        setVoiceError(error.message)
      }
    })
    return () => abort.abort()
  }, [open, gatewayReady, selected, runtime?.realtimeProvider, refreshKey])
  useEffect(() => {
    const name = speakerIdentityLabel(voice)
    if (name) onSpeakerIdentity?.(name)
  }, [voice, voice.label, voice.versionLabel, onSpeakerIdentity])
  useEffect(() => {
    previewAbort.current?.abort()
    if (cachedUrl.current) URL.revokeObjectURL(cachedUrl.current)
    cachedUrl.current = ''
    setPreview({ loading: false, url: '', error: '' })
  }, [open, voice.id])
  useEffect(() => () => {
    previewAbort.current?.abort()
    if (cachedUrl.current) URL.revokeObjectURL(cachedUrl.current)
  }, [])
  const playCache = async event => {
    event?.stopPropagation()
    if (!voice.previewUrl || preview.loading) return
    const abort = new AbortController()
    previewAbort.current = abort
    setPreview({ loading: true, url: '', error: '' })
    try {
      const response = await fetch(voice.previewUrl, { signal: abort.signal })
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('试听缓存暂时不可用')
      const blob = await response.blob()
      if (abort.signal.aborted) return
      if (cachedUrl.current) URL.revokeObjectURL(cachedUrl.current)
      cachedUrl.current = URL.createObjectURL(blob)
      setPreview({ loading: false, url: cachedUrl.current, error: '' })
    } catch (error) {
      if (!abort.signal.aborted) setPreview({ loading: false, url: '', error: error.message })
    }
  }
  const requestVoice = profile => {
    if (!cascade || !profile?.id || busy || voiceChoiceSelected(profile, activeVoice)) return
    setVoiceError('')
    setPendingVoice(profile)
  }
  const selectVoice = async profile => {
    if (!cascade || !profile?.id || busy || voiceChoiceSelected(profile, activeVoice)) return
    setBusy(true)
    setVoiceError('')
    try {
      const result = await readJson(await fetch(apiUrl('voice/confirm'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile_id: profile.id, restart: false }),
      }))
      if (result.applied_to !== 'new_sessions' || result.voice_selection?.voice !== profile.remote_voice_id || result.voice_selection?.provider !== profile.provider) {
        throw new Error('服务未确认默认音色已保存，请刷新后重试。')
      }
      confirmedActive.current = { voice: result.voice_selection.voice, provider: result.voice_selection.provider }
      setVoiceData(current => ({
        ...current,
        active: confirmedActive.current,
      }))
      setPendingVoice(null)
      onSelectProvider('cascade')
      onSpeakerIdentity?.(friendlyVoiceName(profile))
      onVoiceSelected?.({ ...result, label: friendlyVoiceName(profile) })
    } catch (error) {
      setVoiceError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return <div className="header-session">
    <Dialog.Root open={open} onOpenChange={value => { if (!pendingVoice) setOpen(value) }}>
      <Dialog.Trigger className="conversation-settings-trigger" aria-label="语音设置" title={triggerTitle}>
        {sessionVoice.showAvatar && <VoiceAvatar name={sessionVoice.avatarName} />}
        <span className="header-session-copy">
          <span className="header-mode-label">{modeLabel}</span>
          {sessionVoice.textLabel && <span className="header-voice-label">{sessionVoice.textLabel}</span>}
        </span>
        <ChevronDown size={13} aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="conversation-settings-overlay" />
        <Dialog.Content
          className="conversation-settings-panel"
          onInteractOutside={event => { if (pendingVoice) event.preventDefault() }}
          onPointerDownOutside={event => { if (pendingVoice) event.preventDefault() }}
          onFocusOutside={event => { if (pendingVoice) event.preventDefault() }}
          onEscapeKeyDown={event => { if (pendingVoice) event.preventDefault() }}
        >
          <div className="conversation-settings-heading">
            <Dialog.Title>语音设置</Dialog.Title>
            <Dialog.Description className="conversation-settings-sr">模式、音色与连接</Dialog.Description>
            <Dialog.Close aria-label="关闭语音设置">×</Dialog.Close>
          </div>
          <section className="header-settings-section">
            <div className="header-section-line">
              <label htmlFor="header-provider-select">模式</label>
              {selected && <button type="button" className="header-settings-quiet" onClick={() => onSelectProvider('')}>跟随网关默认</button>}
            </div>
            <select
              id="header-provider-select"
              aria-label="选择前台语音引擎"
              disabled={!choice.options.length}
              value={choice.effectiveSelected}
              onChange={event => onSelectProvider(event.target.value)}
            >
              {!choice.options.length && <option value="">尚未获取可用模式</option>}
              {choice.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            {providerNotice && <p role="status">{providerNotice}</p>}
          </section>
          <section className="header-settings-section">
            <label>音色</label>
            {cascade ? (
              voices.length ? (
                <ul className="header-voice-list" role="listbox" aria-label="选择对话音色">
                  {voices.map(profile => {
                    const name = friendlyVoiceName(profile)
                    const selectedVoice = voiceChoiceSelected(profile, activeVoice)
                    return (
                      <li key={profile.id} className="header-voice-choice">
                        <button
                          type="button"
                          role="option"
                          aria-selected={selectedVoice}
                          disabled={busy}
                          onClick={() => requestVoice(profile)}
                        >
                          {showVoiceAvatar(name) && <VoiceAvatar name={name} />}
                          <span>{name}</span>
                          {selectedVoice && <em className="header-voice-current" aria-hidden="true">当前</em>}
                        </button>
                        {selectedVoice && voice.previewUrl && (
                          <button
                            type="button"
                            className="header-voice-preview"
                            disabled={preview.loading}
                            onClick={playCache}
                            aria-label={preview.loading ? '读取缓存' : '试听'}
                          >
                            <Play size={16} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="header-voice-empty">{voice.label}</p>
              )
            ) : (
              <p className="header-voice-empty">{voice.label}</p>
            )}
            {voiceError && <small role="status">{voiceError}</small>}
            {preview.url && <WaveformPlayer src={preview.url} open={open} autoPlay label="当前音色缓存" ariaLabel="当前音色缓存试听" />}
            {preview.error && <p role="alert">{preview.error}</p>}
          </section>
          <section className="header-settings-section">
            <details>
              <summary>连接</summary>
              <dl>
                <div><dt>网关</dt><dd>{gatewayReady ? '已连接' : '未连接'}</dd></div>
                <div><dt>执行端</dt><dd>{backend?.label || '未配置'} · {backend?.ready ? '已就绪' : '未就绪'}</dd></div>
              </dl>
              {voice.versionLabel && voice.versionLabel !== voice.label && <small>{voice.versionLabel}</small>}
              {voice.id && <code title={voice.id}>{voice.id}</code>}
              {voice.provider && <small>音色服务：{voice.provider}</small>}
              {capability.state === 'ready' && capability.items.length > 0 && <ul className="header-capability-chips">
                {capability.items.map(item => <li key={item.id}>{item.label}</li>)}
              </ul>}
              {engineId && <code title={engineId}>{engineId}</code>}
            </details>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <VoiceSwitchConfirm
      open={Boolean(pendingVoice)}
      from={voice.label}
      to={pendingVoice ? friendlyVoiceName(pendingVoice) : ''}
      busy={busy}
      onCancel={() => { if (!busy) setPendingVoice(null) }}
      onConfirm={() => pendingVoice && selectVoice(pendingVoice)}
    />
    <span
      className={`header-agent-state${backend?.ready ? ' ready' : ''}`}
      aria-label={`${backend?.label || '本地执行端'} · ${backend?.ready ? '已就绪' : '未就绪'}`}
      title={`${backend?.label || '本地执行端'} · ${backend?.ready ? '已就绪' : '未就绪'}`}
    >
      <i aria-hidden="true" />
    </span>
  </div>
}
