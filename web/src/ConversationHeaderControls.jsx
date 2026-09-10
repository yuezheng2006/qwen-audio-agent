import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ChevronDown, Play } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import { providerOptions, currentVoiceSummary } from './header-voice-state.js'
import VoiceAvatar, { showVoiceAvatar, voiceIdentityText } from './VoiceAvatar.jsx'
import { modelCapabilitySummary } from './conversation-capability.js'
import { headerSessionVoice } from './audio-ui/visualizer.js'
import WaveformPlayer from './audio-ui/WaveformPlayer.jsx'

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
  onOpenVoices,
  onOpenCatalogue,
}) {
  const [open, setOpen] = useState(false)
  const [voiceData, setVoiceData] = useState({ profiles: [], active: {} })
  const [voiceError, setVoiceError] = useState('')
  const [preview, setPreview] = useState({ loading: false, url: '', error: '' })
  const actionClose = useRef(false)
  const cachedUrl = useRef('')
  const previewAbort = useRef(null)
  const choice = providerOptions(providers, selected, runtime?.realtimeProvider)
  const voice = currentVoiceSummary({
    active: voiceData.active,
    profiles: voiceData.profiles,
    runtime: voiceError ? {} : runtime,
    provider: selected || runtime?.realtimeProvider,
  })
  const routeMatchesRuntime = choice.effectiveSelected === runtime?.realtimeProvider
  const selectedProvider = providers?.find(item => item.key === choice.effectiveSelected)
  const displayedModel = selectedProvider?.model || (routeMatchesRuntime ? model.id : '')
  const modeLabel = choice.options.find(option => option.value === choice.effectiveSelected)?.label || '语音设置'
  const capability = modelCapabilitySummary(model, { gatewayReady, routeMatchesRuntime })
  const sessionVoice = headerSessionVoice({ label: voice.label })
  const identityText = voiceIdentityText(voice.label)
  const engineId = displayedModel || capability.modelId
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
        setVoiceData(data)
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
    previewAbort.current?.abort()
    if (cachedUrl.current) URL.revokeObjectURL(cachedUrl.current)
    cachedUrl.current = ''
    setPreview({ loading: false, url: '', error: '' })
  }, [open, voice.id])
  useEffect(() => () => {
    previewAbort.current?.abort()
    if (cachedUrl.current) URL.revokeObjectURL(cachedUrl.current)
  }, [])
  const playCache = async () => {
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
  const openLibrary = () => {
    actionClose.current = true
    setOpen(false)
    onOpenVoices()
  }
  const openCatalogue = () => {
    actionClose.current = true
    setOpen(false)
    onOpenCatalogue?.()
  }
  return <div className="header-session">
    <Dialog.Root open={open} onOpenChange={value => { actionClose.current = false; setOpen(value) }}>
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
        <Dialog.Content className="conversation-settings-panel" onCloseAutoFocus={event => { if (actionClose.current) event.preventDefault() }}>
          <div className="conversation-settings-heading">
            <Dialog.Title>语音设置</Dialog.Title>
            <Dialog.Description className="conversation-settings-sr">模式、音色与连接</Dialog.Description>
            <Dialog.Close aria-label="关闭语音设置">×</Dialog.Close>
          </div>
          <section className="header-settings-section">
            <label htmlFor="header-provider-select">模式</label>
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
            {selected && <button type="button" onClick={() => onSelectProvider('')}>跟随网关默认</button>}
            {providerNotice && <p role="status">{providerNotice}</p>}
          </section>
          <section className="header-settings-section">
            <label>音色</label>
            <div className="header-voice-now" aria-label={voice.label}>
              {showVoiceAvatar(voice.label) && <VoiceAvatar name={voice.label} />}
              {identityText && <strong title={voice.label}>{identityText}</strong>}
              <button type="button" onClick={openLibrary}>更换</button>
              {voice.previewUrl && (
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
            </div>
            {voiceError && <small role="status">{voiceError}</small>}
            {preview.url && <WaveformPlayer src={preview.url} open={open} autoPlay label="当前音色缓存" ariaLabel="当前音色缓存试听" />}
            {preview.error && <p role="alert">{preview.error}</p>}
          </section>
          <section className="header-settings-section">
            <label>连接</label>
            <dl>
              <div><dt>网关</dt><dd>{gatewayReady ? '已连接' : '未连接'}</dd></div>
              <div><dt>执行端</dt><dd>{backend?.label || '未配置'} · {backend?.ready ? '已就绪' : '未就绪'}</dd></div>
            </dl>
            <details>
              <summary>详情</summary>
              {voice.versionLabel && voice.versionLabel !== voice.label && <small>{voice.versionLabel}</small>}
              {voice.id && <code title={voice.id}>{voice.id}</code>}
              {voice.provider && <small>音色服务：{voice.provider}</small>}
              {capability.state === 'ready' && capability.items.length > 0 && <ul className="header-capability-chips">
                {capability.items.map(item => <li key={item.id}>{item.label}</li>)}
              </ul>}
              {engineId && <code title={engineId}>{engineId}</code>}
              {onOpenCatalogue && (
                <button type="button" onClick={openCatalogue}>打开模型与配置</button>
              )}
            </details>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <span
      className={`header-agent-state${backend?.ready ? ' ready' : ''}`}
      aria-label={`${backend?.label || '本地执行端'} · ${backend?.ready ? '已就绪' : '未就绪'}`}
      title={`${backend?.label || '本地执行端'} · ${backend?.ready ? '已就绪' : '未就绪'}`}
    >
      <i aria-hidden="true" />
    </span>
  </div>
}
