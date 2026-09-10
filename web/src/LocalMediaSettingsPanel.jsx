import { useEffect, useRef, useState } from 'react'
import { configureNativeServices, isNativeClient, readNativeEnvironment } from './desktop-bridge.js'
import './local-media-settings.css'

const GROUPS = [
  { title: '原创歌曲 · ACE-Step', detail: '连接你已安装并启动的 ACE-Step 服务。', fields: [['SINGING_ACE_URL', 'ACE-Step 服务地址', 'http://127.0.0.1:8001']] },
  { title: '歌声转换 · Seed-VC', detail: '选择已准备好的 Python 环境、推理脚本和模型文件。', fields: [['SINGING_SEED_PYTHON', 'Seed-VC Python 路径', '/绝对路径/bin/python'], ['SINGING_SEED_SCRIPT', 'Seed-VC 推理脚本', '/绝对路径/inference.py'], ['SINGING_SEED_CHECKPOINT', 'Seed-VC 模型权重', '/绝对路径/model.pth'], ['SINGING_SEED_CONFIG', 'Seed-VC 配置文件', '/绝对路径/config.yml']] },
  { title: '可选字幕扩展 · AutoSubs', detail: '聆界转录与字幕不依赖此工具。仅在需要扩展时指定其可执行文件。', fields: [['LINGORA_AUTOSUBS_PATH', 'AutoSubs 路径', '/绝对路径/AutoSubs']] },
]
const ONLINE = [
  { name: 'MiniMax Music', key: 'MINIMAX_API_KEY', region: 'SINGING_MINIMAX_REGION', detail: '与 MiniMax 语音服务共用 API 密钥；音乐权限由服务商账户决定。' },
  { name: 'Mureka', key: 'MUREKA_API_KEY', region: 'SINGING_MUREKA_REGION', detail: '输入歌词与曲风生成歌曲，结果可分别试听和下载。' },
]
const SECRET = 'SINGING_ACE_API_KEY'

export default function LocalMediaSettingsPanel({ active, onEnvironmentChange }) {
  const [environment, setEnvironment] = useState(null)
  const [draft, setDraft] = useState({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const loaded = useRef(false)
  const alive = useRef(true)
  const native = isNativeClient()
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!active || !native || (loaded.current && !revision)) return undefined
    let disposed = false
    setLoading(true); setError('')
    readNativeEnvironment().then(data => {
      if (!data) throw new Error('本机配置读取失败。')
      if (!disposed) { setEnvironment(data); loaded.current = true }
    }).catch(reason => { if (!disposed) setError(reason.message) }).finally(() => { if (!disposed) setLoading(false) })
    return () => { disposed = true }
  }, [active, native, revision])
  const update = (key, value) => {
    setDraft(previous => ({ ...previous, [key]: value }))
    setNotice('')
  }
  const changes = Object.fromEntries(Object.entries(draft).filter(([key, value]) => (key === SECRET || ONLINE.some(provider => provider.key === key)) ? value.trim() : value !== (environment?.media?.[key] || '')))
  const save = async event => {
    event.preventDefault()
    if (saving || !Object.keys(changes).length) return
    setSaving(true); setError(''); setNotice('')
    try {
      const data = await configureNativeServices(changes)
      if (!data) throw new Error('服务未返回保存结果，请重新检查配置。')
      if (!alive.current) return
      setEnvironment(data); setDraft({}); onEnvironmentChange?.(data)
      setNotice(data.saved === false ? '没有需要保存的更改。' : '媒体配置已保存在本机，重启本机服务后生效。')
    } catch (reason) { if (alive.current) setError(reason.message) }
    finally { if (alive.current) setSaving(false) }
  }
  if (!active) return null
  return <section className="local-media-settings catalogue-panel" aria-label="歌曲与字幕配置">
    <header className="catalogue-panel-header"><strong>歌曲与字幕工具</strong><button type="button" disabled={!native || loading || saving} onClick={() => setRevision(value => value + 1)}>{loading ? '读取中…' : '重新读取媒体配置'}</button></header>
    <p className="local-media-note">在线歌曲使用你自己的服务商账户，仅点击生成时发起请求。保存配置不会生成歌曲或产生生成费用。</p>
    {!native && <p className="local-media-note">请在聆界桌面客户端配置歌曲服务。</p>}
    <form onSubmit={save}><fieldset disabled={!native || !environment || loading || saving}>
      {ONLINE.map(provider => <section className="local-media-group" key={provider.key}>
        <h3>在线歌曲 · {provider.name}</h3><p>{provider.detail}</p>
        <div className="local-media-fields">
          <label className="voice-field"><span>{provider.name} API 密钥 · {environment?.services?.[provider.key] ? '已配置' : '未配置'}</span><input aria-label={`${provider.name} API 密钥`} type="password" autoComplete="new-password" value={draft[provider.key] || ''} placeholder="留空保持原密钥" onChange={event => update(provider.key, event.target.value)} /><small>密钥仅保存在本机，由本机网关调用，不回显已有值。</small></label>
          <label className="voice-field"><span>{provider.name} 账户区域</span><select aria-label={`${provider.name} 账户区域`} value={draft[provider.region] ?? (environment?.media?.[provider.region] || '')} onChange={event => update(provider.region, event.target.value)}><option value="">默认 · 国际站</option><option value="global">国际站</option><option value="china">国内站</option></select><small>请选择申请此密钥的平台，区域不匹配会导致鉴权失败。</small></label>
        </div>
      </section>)}
      <details className="local-media-advanced"><summary>高级 · 本地引擎与字幕扩展</summary><p className="local-media-note">仅连接你已自行准备的本机工具，不会自动安装或启动。</p>
      {GROUPS.map(group => { const Container = group.title.includes('AutoSubs') ? 'details' : 'section'; return <Container className="local-media-group" key={group.title}>{group.title.includes('AutoSubs') ? <summary>{group.title}</summary> : <h3>{group.title}</h3>}<p>{group.detail}</p><div className="local-media-fields">{group.fields.map(([key, label, placeholder]) => <label className="voice-field" key={key}><span>{label}</span><input aria-label={label} spellCheck={false} autoComplete="off" value={draft[key] ?? environment?.media?.[key] ?? ''} placeholder={placeholder} onChange={event => update(key, event.target.value)} /><small>留空可清除已保存的覆盖配置。</small></label>)}{group.title.includes('ACE-Step') && <label className="voice-field"><span>ACE-Step API 密钥 · {environment?.services?.[SECRET] ? '已配置' : '未配置'}</span><input aria-label="ACE-Step API 密钥" type="password" autoComplete="new-password" value={draft[SECRET] || ''} placeholder="留空保持原密钥" onChange={event => update(SECRET, event.target.value)} /><small>密钥仅保存到本机，不回显已有值。</small></label>}</div></Container> })}
      </details>
    </fieldset><div className="local-media-actions"><button type="submit" className="voice-primary-btn" disabled={!native || loading || saving || !Object.keys(changes).length}>{saving ? '正在保存媒体配置…' : '保存媒体配置'}</button>{Object.keys(changes).length > 0 && <span>有未保存的更改</span>}</div></form>
    {error && <p role="alert" className="settings-error">{error}</p>}{notice && <p role="status" className="studio-success">{notice}</p>}
  </section>
}
