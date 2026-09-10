import { isVoiceVisible, recommendedVoiceProfiles } from './voice-gallery.js'
import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import './voice-design.css'

async function jsonRequest(path, body) {
  const response = await fetch(apiUrl(path), { ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(75000) })
  const payload = await response.json()
  if (!response.ok) throw new Error(`${payload.error || payload.user_message || '请求失败，请稍后重试。'}${payload.remote_voice_id ? ` 音色 ID：${payload.remote_voice_id}；模型：${payload.target_model || ''}` : ''}`)
  return payload
}

export default function VoiceDesignPanel({ open = true, onCreated, onUseVoice }) {
  const [label, setLabel] = useState('')
  const [description, setDescription] = useState('')
  const [previewText, setPreviewText] = useState('你好，欢迎来到聆界。让我们用自然温暖的声音，讲述一个新的故事。')
  const [provider, setProvider] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [profile, setProfile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const audio = useRef(null)
  const revision = useRef(0)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!open) { audio.current?.pause(); return }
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
  useEffect(() => { const element = audio.current; return () => element?.pause() }, [open, preview])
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
    setBusy(true); setError(''); audio.current?.pause()
    try {
      const response = await fetch(apiUrl('voice/preview'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile_id: selectedId }), signal: AbortSignal.timeout(75000) })
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.error || '试听生成失败，请稍后重试。') }
      await response.arrayBuffer()
      setPreview(apiUrl(`voice/profiles/${encodeURIComponent(selectedId)}/preview`))
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const create = async event => {
    event.preventDefault(); if (busy) return; setBusy(true); setError(''); setPreview(''); audio.current?.pause()
    try {
      const result = await jsonRequest('voice/design', { provider: 'dashscope', label, description, preview_text: previewText })
      accept(result.profile)
      const sample = result.preview_audio
      if (sample?.response_format === 'wav' && typeof sample.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(sample.data)) setPreview(`data:audio/wav;base64,${sample.data}`)
    } catch (reason) { setError(`${reason.message} 如请求超时，请先在声音库检查是否已创建，避免重复提交。`) }
    finally { setBusy(false) }
  }
  return <section className="catalogue-panel voice-design-panel">
    <header className="catalogue-panel-header"><strong>声音设计</strong><span>用文字创造新音色</span><button type="button" disabled={busy} onClick={() => setRefresh(value => value + 1)}>刷新设计服务</button></header>
    <p className="environment-note">先描述想要的声音，再生成音色；审核通过后试听并用于合成。</p><details className="design-service-details"><summary>服务与费用</summary><p>使用北京地域百炼 CosyVoice v3.5-plus。创建会调用云端服务，按供应商规则计费；无需上传参考录音。</p></details>
    {!provider?.design_configured && <p className="studio-form-hint">{provider ? '请先在「模型与配置」配置北京地域百炼密钥。' : '当前服务尚未提供声音设计，请确认 Gateway 已更新并连接。'}</p>}
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="design-workspace"><form onSubmit={create} className="environment-fields design-input"><h3>描述新声音</h3>
      <label className="voice-field"><span>音色名称</span><input value={label} maxLength={80} required disabled={busy} onChange={e => setLabel(e.target.value)} placeholder="例如：温暖故事旁白" /></label>
      <label className="voice-field"><span>声音描述</span><textarea value={description} maxLength={500} required disabled={busy} onChange={e => setDescription(e.target.value)} placeholder="温暖沉稳的成年女声，语速舒缓，吐字清晰，适合讲述睡前故事。" /></label>
      <details className="design-preview-settings"><summary>试听文稿与参数</summary><p>默认提供一段中文试听文稿，可按用途修改。</p><label className="voice-field"><span>试听文稿（15–200字）</span><textarea aria-label="试听文稿（15–200字）" value={previewText} minLength={15} maxLength={200} required disabled={busy} onChange={e => setPreviewText(e.target.value)} /></label></details>
      <div className="design-action-bar"><small>创建成功即保存；审核未通过前不能用于合成。</small><button type="submit" className="voice-primary-btn" disabled={busy || !provider?.design_configured || !label.trim() || !description.trim() || previewText.trim().length < 15}>{busy ? '处理中…' : '生成并保存音色'}</button></div>
    </form>
    <section className="design-result" aria-label="设计结果"><h3>音色与试听</h3>{!profile && <p className="studio-form-hint">生成新音色，或选择已保存的设计，查看审核状态并试听。</p>}
    {profiles.length > 0 && <label className="voice-field"><span>已保存的设计音色</span><select value={profile?.id || ''} disabled={busy} onChange={e => { audio.current?.pause(); setPreview(''); setProfile(profiles.find(item => item.id === e.target.value) || null) }}><option value="">选择已有设计，检查审核状态</option>{selectableDesigns.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
    {profile && <div className="environment-checks">
      <p role="status">{profile.label} · {['ready', 'confirmed'].includes(profile.status) ? '审核通过，可用于合成' : profile.status === 'failed' ? '审核未通过' : '已保存到声音库，等待审核；点击检查状态后再使用'}</p>
      {preview && <audio ref={audio} controls src={preview} preload="none" style={{ maxWidth: '100%' }} />}
      <button type="button" disabled={busy || !['ready', 'confirmed'].includes(profile.status)} onClick={previewSavedVoice}>试听已保存音色</button>
      <button className="catalogue-refresh" disabled={busy} onClick={() => check(profile.id)}>检查音色状态</button>
      <button className="voice-primary-btn" disabled={busy || !['ready', 'confirmed'].includes(profile.status)} onClick={() => onUseVoice?.(profile)}>用于合成</button>
    </div>}
    </section></div>
  </section>
}
