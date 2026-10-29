import VoiceIllustration from './ui/VoiceIllustration.jsx'
import { designServiceCaption, designModelChipLabel, voiceServiceLabel, isVoiceVisible, recommendedVoiceProfiles } from './voice-gallery.js'
import { applyVoiceDesignPreset, VOICE_DESIGN_PRESETS } from './voice-design-presets.js'
import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import WaveformPlayer from './audio-ui/WaveformPlayer.jsx'
import { StudioPage } from './ui/StudioPage.jsx'
import { Button, Icon, SpotlightCard } from './ui/index.js'
import './voice-design.css'

async function jsonRequest(path, body) {
  const response = await fetch(apiUrl(path), { ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(75000) })
  const payload = await response.json()
  if (!response.ok) throw new Error(`${payload.error || payload.user_message || '请求失败，请稍后重试。'}${payload.remote_voice_id ? ` 音色 ID：${payload.remote_voice_id}；模型：${payload.target_model || ''}` : ''}`)
  return payload
}

const PLATFORM_MARK = { dashscope: '通', fish: 'F', minimax: 'M' }

function designHint(providerId) {
  if (providerId === 'fish') return '保存后的配音使用 Drama 3。'
  if (providerId === 'minimax') return '创建后即可试听，配音绑定所选模型。'
  return '新音色绑定所选模型，之后的试听和配音也用它。'
}

function modelChoices(provider) {
  const models = provider?.design_models || [provider?.design_model].filter(Boolean)
  const featured = provider?.id === 'dashscope' || provider?.id === 'minimax' ? 2 : models.length
  if (models.length <= featured) return { current: models, earlier: [] }
  return { current: models.slice(0, featured), earlier: models.slice(featured) }
}

function designStatusCopy(profile) {
  if (['ready', 'confirmed'].includes(profile.status)) return '可用于配音'
  if (profile.status === 'failed') return '审核未通过'
  return '已保存到声音库，等待审核；点击检查状态后再使用'
}

export default function VoiceDesignPanel({ open = true, onCreated, onUseVoice }) {
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [previewText, setPreviewText] = useState('你好，欢迎来到聆界。让我们用自然温暖的声音，讲述一个新的故事。')
  const [provider, setProvider] = useState(null)
  const [designProviders, setDesignProviders] = useState([])
  const [candidates, setCandidates] = useState([])
  const [model, setModel] = useState('')
  const [profiles, setProfiles] = useState([])
  const [profile, setProfile] = useState(null)
  const [preview, setPreview] = useState('')
  const [presetId, setPresetId] = useState('')
  const [showEarlier, setShowEarlier] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!open) return
    let live = true
    const requestedRevision = revision.current
    setError('')
    Promise.all([jsonRequest('voice/capabilities'), jsonRequest('voice/profiles')]).then(([caps, voices]) => {
      if (!live) return
      const supported = (caps.providers || []).filter(item => item.can_design)
      setDesignProviders(supported)
      const nextProvider = supported.find(item => item.design_configured) || supported[0] || null
      setProvider(nextProvider)
      const models = nextProvider?.design_models || [nextProvider?.design_model].filter(Boolean)
      setModel(current => models.includes(current) ? current : nextProvider?.design_model || models[0] || '')
      if (revision.current !== requestedRevision) return
      setProfiles((voices.profiles || []).filter(item => isVoiceVisible(item) && item.source === 'design'))
    }).catch(() => { if (live) { setProvider(null); setError('无法读取声音设计服务，请检查 Gateway 后重新打开此页。') } })
    return () => { live = false }
  }, [open, refresh])
  const readyDesigns = recommendedVoiceProfiles(profiles)
  const selectableDesigns = [...readyDesigns, ...profiles.filter(item => !['ready', 'confirmed'].includes(item.status))]
  const accept = next => { if (!next?.id) throw new Error('服务没有返回有效音色，请先到声音库检查，避免重复提交。'); revision.current += 1; setProfile(next); setProfiles(items => [next, ...items.filter(item => item.id !== next.id)]); onCreated?.(next) }
  const check = async id => {
    setBusy(true); setError('')
    try { const result = await jsonRequest(`voice/design/${encodeURIComponent(id)}/status`, {}); accept(result.profile) }
    catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const previewSavedVoice = async () => {
    if (busy || !profile || !['ready', 'confirmed'].includes(profile.status)) return
    const selectedId = profile.id
    setBusy(true); setError('')
    try {
      const response = await fetch(apiUrl('voice/preview'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile_id: selectedId }), signal: AbortSignal.timeout(75000) })
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.error || '试听生成失败，请稍后重试。') }
      await response.arrayBuffer()
      setPreview(apiUrl(`voice/profiles/${encodeURIComponent(selectedId)}/preview`))
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const create = async event => {
    event.preventDefault(); if (busy) return; setBusy(true); setError(''); setPreview('')
    try {
      const result = await jsonRequest('voice/design', { provider: provider.id, target_model: model, label, description, preview_text: previewText })
      if (result.candidates) { setCandidates(result.candidates); setProfile(null); return }
      setCandidates([])
      accept(result.profile)
      const sample = result.preview_audio
      const mime = sample?.response_format === 'mp3' ? 'audio/mpeg' : sample?.response_format === 'wav' ? 'audio/wav' : ''
      if (mime && typeof sample.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(sample.data)) setPreview(`data:${mime};base64,${sample.data}`)
    } catch (reason) { setError(`${reason.message} 如请求超时，请先在声音库检查是否已创建，避免重复提交。`) }
    finally { setBusy(false) }
  }
  const saveCandidate = async candidate => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await jsonRequest(`voice/design/candidates/${encodeURIComponent(candidate.id)}/save`, {})
      accept(result.profile)
      setPreview(`data:audio/wav;base64,${candidate.preview_audio.data}`)
      setCandidates(items => items.filter(item => item.id !== candidate.id))
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const applyPreset = preset => {
    const next = applyVoiceDesignPreset(preset, { label, description })
    setPresetId(preset.id)
    setLabel(next.label)
    setDescription(next.description)
  }
  const selectSaved = next => {
    setPreview('')
    setProfile(next)
  }
  const canCreate = Boolean(provider?.design_configured && model && label.trim() && description.trim() && previewText.trim().length >= 15)
  const serviceCaption = designServiceCaption(provider ? { ...provider, design_model: model } : null)
  const choices = modelChoices(provider)
  const earlierOpen = showEarlier || choices.earlier.includes(model)

  return (
    <StudioPage className="voice-design-panel">
      <header className="voice-design-heading studio-tool-heading">
        <div className="voice-design-heading-copy">
          <h2>声音设计</h2>
          <p className="voice-design-service">{serviceCaption}</p>
        </div>
        <button type="button" className="ui-button--icon" disabled={busy} aria-label="刷新设计服务" onClick={() => setRefresh(value => value + 1)}>
          <Icon name="refresh" size={16} />
        </button>
      </header>
      {!provider?.design_configured && <p className="studio-form-hint">{provider ? `请先到设置 → 账号与密钥配置 ${voiceServiceLabel(provider.id)}。` : '当前服务尚未提供声音设计，请确认 Gateway 已更新并连接。'}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <div className="design-workspace">
        <form id="voice-design-form" onSubmit={create} className="environment-fields design-input">
          <div className="design-model-field">
            <div className="design-platform-row" role="radiogroup" aria-label="声音设计服务">
              {designProviders.map(item => {
                const selected = provider?.id === item.id
                return (
                  <SpotlightCard
                    key={item.id}
                    as="button"
                    type="button"
                    role="radio"
                    className="design-platform-card"
                    aria-checked={selected}
                    aria-label={voiceServiceLabel(item.id)}
                    disabled={busy}
                    onClick={() => {
                      setShowEarlier(false)
                      setProvider(item)
                      const models = item.design_models || [item.design_model].filter(Boolean)
                      setModel(current => models.includes(current) ? current : item.design_model || models[0] || '')
                    }}
                  >
                    <span className="design-platform-mark" aria-hidden="true">{PLATFORM_MARK[item.id] || voiceServiceLabel(item.id).slice(0, 1)}</span>
                    <strong>{voiceServiceLabel(item.id)}</strong>
                  </SpotlightCard>
                )
              })}
            </div>
            {choices.current.length > 1 && (
              <div className="design-model-chips" role="radiogroup" aria-label="声音设计模型">
                {choices.current.map(value => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    className="design-preset-chip"
                    aria-checked={model === value}
                    aria-pressed={model === value}
                    disabled={busy || !provider}
                    onClick={() => setModel(value)}
                  >
                    {designModelChipLabel(value)}
                  </button>
                ))}
                {choices.earlier.length > 0 && (
                  <button
                    type="button"
                    className="design-earlier-toggle"
                    aria-expanded={earlierOpen}
                    disabled={busy}
                    onClick={() => setShowEarlier(open => !open)}
                  >
                    {earlierOpen ? '收起更早型号' : `更早型号 ${choices.earlier.length}`}
                  </button>
                )}
              </div>
            )}
            {earlierOpen && choices.earlier.length > 0 && (
              <div className="design-model-chips design-model-chips-earlier" role="radiogroup" aria-label="更早的声音设计模型">
                {choices.earlier.map(value => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    className="design-preset-chip"
                    aria-checked={model === value}
                    aria-pressed={model === value}
                    disabled={busy || !provider}
                    onClick={() => setModel(value)}
                  >
                    {designModelChipLabel(value)}
                  </button>
                ))}
              </div>
            )}
            <small>{provider?.design_configured === false ? `请先到设置配置 ${voiceServiceLabel(provider.id)}。` : designHint(provider?.id)}</small>
          </div>
          <h3>描述新声音</h3>
          <div className="design-preset-row" role="group" aria-label="声音预设">
            {VOICE_DESIGN_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className="design-preset-chip"
                aria-pressed={presetId === preset.id}
                disabled={busy}
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <label className="voice-field">
            <span>音色名称</span>
            <input aria-label="音色名称" value={label} maxLength={80} required disabled={busy} onChange={e => setLabel(e.target.value)} placeholder="例如：温暖故事旁白" />
            <small>{label.length}/80</small>
          </label>
          <label className="voice-field">
            <span>声音描述</span>
            <textarea aria-label="声音描述" value={description} maxLength={500} required disabled={busy} onChange={e => { setPresetId(''); setDescription(e.target.value) }} placeholder="温暖沉稳的成年女声，语速舒缓，吐字清晰，适合讲述睡前故事。" />
            <small>{description.length}/500</small>
          </label>
          <details className="design-preview-settings">
            <summary>试听文稿与参数</summary>
            <p>默认提供一段中文试听文稿，可按用途修改。</p>
            <label className="voice-field">
              <span>试听文稿（15–200字）</span>
              <textarea aria-label="试听文稿（15–200字）" value={previewText} minLength={15} maxLength={200} required disabled={busy} onChange={e => setPreviewText(e.target.value)} />
              <small>{previewText.length}/200</small>
            </label>
          </details>
        </form>

        <section className="design-result" aria-label="设计结果">
          <h3>音色与试听</h3>
          {candidates.length > 0 && <div className="design-candidates">
            <p>试听后选择一个保存。候选保留 30 分钟；重启服务后失效。</p>
            {candidates.map((candidate, index) => <article key={candidate.id}>
              <strong>候选音色 {index + 1}</strong>
              <WaveformPlayer src={`data:audio/wav;base64,${candidate.preview_audio.data}`} open={open} label={`候选音色 ${index + 1}`} />
              <Button disabled={busy} onClick={() => saveCandidate(candidate)}>保存此音色</Button>
            </article>)}
          </div>}
          {!profile && !candidates.length && <div className="voice-illustrated-empty"><VoiceIllustration /><p className="studio-form-hint">描述理想的声音，生成后在这里试听。</p></div>}
          {selectableDesigns.length > 0 && (
            <div className="design-saved-list" role="list" aria-label="已保存设计">
              {selectableDesigns.map(item => (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className="design-saved-row ui-structural-button"
                  aria-pressed={profile?.id === item.id}
                  disabled={busy}
                  onClick={() => selectSaved(item)}
                >
                  <span>{item.label}</span>
                  <small>{['ready', 'confirmed'].includes(item.status) ? '可用' : item.status === 'failed' ? '未通过' : '审核中'}</small>
                </button>
              ))}
            </div>
          )}
          {profile && (
            <div className="environment-checks">
              <p role="status">{profile.label} · {designStatusCopy(profile)}</p>
              {preview && <WaveformPlayer src={preview} open={open} label={profile.label} className="design-preview-player" />}
              <button type="button" disabled={busy || !['ready', 'confirmed'].includes(profile.status)} onClick={previewSavedVoice}>试听已保存音色</button>
              <button className="catalogue-refresh" disabled={busy} onClick={() => check(profile.id)}>检查音色状态</button>
              <button className="voice-primary-btn" disabled={busy || !['ready', 'confirmed'].includes(profile.status)} onClick={() => onUseVoice?.(profile)}>用于配音</button>
            </div>
          )}
        </section>
      </div>

      <div className="design-action-bar studio-tool-actions">
        <small>{provider?.id === 'minimax'
          ? '无需参考录音。创建走云端，完成后可直接试听和配音。'
          : provider?.id === 'fish'
            ? '无需参考录音。先生成候选，保存并通过检查后才能配音。'
            : '无需参考录音。创建走云端，审核未通过前不能配音。'}</small>
        <Button
          type="submit"
          form="voice-design-form"
          variant="primary"
          className="voice-primary-btn"
          disabled={busy || !canCreate}
        >
          {busy ? '处理中…' : provider?.id === 'fish' ? '生成候选音色' : '生成并保存音色'}
        </Button>
      </div>
    </StudioPage>
  )
}
