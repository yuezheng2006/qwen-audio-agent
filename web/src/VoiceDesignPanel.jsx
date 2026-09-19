import { designServiceCaption, isVoiceVisible, recommendedVoiceProfiles } from './voice-gallery.js'
import { applyVoiceDesignPreset, VOICE_DESIGN_PRESETS } from './voice-design-presets.js'
import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import WaveformPlayer from './audio-ui/WaveformPlayer.jsx'
import { Button, Icon } from './ui/index.js'
import './voice-design.css'

async function jsonRequest(path, body) {
  const response = await fetch(apiUrl(path), { ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(75000) })
  const payload = await response.json()
  if (!response.ok) throw new Error(`${payload.error || payload.user_message || '请求失败，请稍后重试。'}${payload.remote_voice_id ? ` 音色 ID：${payload.remote_voice_id}；模型：${payload.target_model || ''}` : ''}`)
  return payload
}

function designStatusCopy(profile) {
  if (['ready', 'confirmed'].includes(profile.status)) return '审核通过，可用于合成'
  if (profile.status === 'failed') return '审核未通过'
  return '已保存到声音库，等待审核；点击检查状态后再使用'
}

export default function VoiceDesignPanel({ open = true, onCreated, onUseVoice }) {
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [previewText, setPreviewText] = useState('你好，欢迎来到聆界。让我们用自然温暖的声音，讲述一个新的故事。')
  const [provider, setProvider] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [profile, setProfile] = useState(null)
  const [preview, setPreview] = useState('')
  const [presetId, setPresetId] = useState('')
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
      setProvider(caps.providers?.find(item => item.id === 'dashscope' && item.can_design) || null)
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
      const result = await jsonRequest('voice/design', { provider: 'dashscope', label, description, preview_text: previewText })
      accept(result.profile)
      const sample = result.preview_audio
      if (sample?.response_format === 'wav' && typeof sample.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(sample.data)) setPreview(`data:audio/wav;base64,${sample.data}`)
    } catch (reason) { setError(`${reason.message} 如请求超时，请先在声音库检查是否已创建，避免重复提交。`) }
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
  const canCreate = Boolean(provider?.design_configured && label.trim() && description.trim() && previewText.trim().length >= 15)
  const serviceCaption = designServiceCaption(provider)

  return (
    <section className="voice-studio-body voice-design-panel">
      <header className="voice-design-heading">
        <div className="voice-design-heading-copy">
          <h2>声音设计</h2>
          <p className="voice-design-service">{serviceCaption}</p>
        </div>
        <button type="button" className="ui-button--icon" disabled={busy} aria-label="刷新设计服务" onClick={() => setRefresh(value => value + 1)}>
          <Icon name="refresh" size={16} />
        </button>
      </header>
      {!provider?.design_configured && <p className="studio-form-hint">{provider ? '请先到设置 → 账号与密钥申请并填写北京地域百炼密钥。' : '当前服务尚未提供声音设计，请确认 Gateway 已更新并连接。'}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <div className="design-workspace">
        <form id="voice-design-form" onSubmit={create} className="environment-fields design-input">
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
          {!profile && <p className="studio-form-hint">生成新音色，或选择已保存的设计，查看审核状态并试听。</p>}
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
              <button className="voice-primary-btn" disabled={busy || !['ready', 'confirmed'].includes(profile.status)} onClick={() => onUseVoice?.(profile)}>用于合成</button>
            </div>
          )}
        </section>
      </div>

      <div className="design-action-bar">
        <small>无需参考录音；创建走云端，按供应商规则计费。审核未通过前不能用于合成。</small>
        <Button
          type="submit"
          form="voice-design-form"
          variant="primary"
          className="voice-primary-btn"
          disabled={busy || !canCreate}
        >
          {busy ? '处理中…' : '生成并保存音色'}
        </Button>
      </div>
    </section>
  )
}
