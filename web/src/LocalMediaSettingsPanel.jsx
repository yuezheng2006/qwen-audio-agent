import { useEffect, useRef, useState } from 'react'
import { configureNativeServices, isNativeClient, readNativeEnvironment } from './desktop-bridge.js'
import { loadServiceFlags } from './service-credentials.js'
import './local-media-settings.css'

const GROUPS = [
  { title: '原创歌曲 · ACE-Step', detail: '连接你已安装并启动的 ACE-Step 服务。密钥在「账号与密钥」。', fields: [['SINGING_ACE_URL', 'ACE-Step 服务地址', 'http://127.0.0.1:8001']] },
  { title: '本地歌曲 · YuE2 MLX', detail: '使用已安装的 Apple Silicon Python 环境与权重。离线运行，需接电；模型仅限非商业用途。', fields: [['SINGING_YUE_PYTHON', 'YuE2 Python 路径', '/绝对路径/.venv/bin/python'], ['SINGING_YUE_MODEL', 'YuE2 模型目录', '/绝对路径/models/converted'], ['SINGING_YUE_VAE', 'YuE2 VAE 目录', '/绝对路径/models/vae']] },
  { title: '歌声转换 · Seed-VC', detail: '选择已准备好的 Python 环境、推理脚本和模型文件。', fields: [['SINGING_SEED_PYTHON', 'Seed-VC Python 路径', '/绝对路径/bin/python'], ['SINGING_SEED_SCRIPT', 'Seed-VC 推理脚本', '/绝对路径/inference.py'], ['SINGING_SEED_CHECKPOINT', 'Seed-VC 模型权重', '/绝对路径/model.pth'], ['SINGING_SEED_CONFIG', 'Seed-VC 配置文件', '/绝对路径/config.yml']] },
  { title: '可选字幕扩展 · AutoSubs', detail: '聆界转录与字幕不依赖此工具。仅在需要扩展时指定其可执行文件。', fields: [['LINGORA_AUTOSUBS_PATH', 'AutoSubs 路径', '/绝对路径/AutoSubs']] },
]
const ONLINE = [
  { name: 'MiniMax Music', region: 'SINGING_MINIMAX_REGION', defaultLabel: '默认 · 国际站', chinaLabel: '国内站', detail: '与 MiniMax 语音服务共用密钥。先到「账号与密钥」填写 MiniMax。' },
  { name: 'Mureka', region: 'SINGING_MUREKA_REGION', defaultLabel: '默认 · 中文站', chinaLabel: '中文站', detail: '先到「账号与密钥」填写 Mureka，再选择账户区域。' },
]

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
    if (!active || (loaded.current && !revision)) return undefined
    let disposed = false
    setLoading(true); setError('')
    const read = native
      ? readNativeEnvironment()
      : loadServiceFlags().then(services => ({ services, media: {} }))
    read.then(data => {
      if (!data) throw new Error('本机配置读取失败。')
      if (!disposed) { setEnvironment(data); loaded.current = true }
    }).catch(reason => { if (!disposed) setError(reason.message) }).finally(() => { if (!disposed) setLoading(false) })
    return () => { disposed = true }
  }, [active, native, revision])
  const update = (key, value) => {
    setDraft(previous => ({ ...previous, [key]: value }))
    setNotice('')
  }
  const changes = Object.fromEntries(Object.entries(draft).filter(([key, value]) => value !== (environment?.media?.[key] || '')))
  const save = async event => {
    event.preventDefault()
    if (saving || !native || !Object.keys(changes).length) return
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
    <header className="catalogue-panel-header"><strong>歌曲与字幕工具</strong><button type="button" disabled={loading || saving} onClick={() => { loaded.current = false; setRevision(value => value + 1) }}>{loading ? '读取中…' : '重新读取媒体配置'}</button></header>
    <p className="local-media-note">API 密钥只在「账号与密钥」填写，这里不回显、也不接收密钥。</p>
    {!native && <p className="local-media-note">本地引擎路径请用桌面客户端。</p>}
    <form onSubmit={save}>
      <fieldset disabled={!environment || loading || saving}>
        {ONLINE.map(provider => (
          <section className="local-media-group" key={provider.region}>
            <h3>在线歌曲 · {provider.name}</h3><p>{provider.detail}</p>
            <div className="local-media-fields">
              <label className="voice-field"><span>{provider.name} 账户区域</span><select aria-label={`${provider.name} 账户区域`} disabled={!native} value={draft[provider.region] ?? (environment?.media?.[provider.region] || '')} onChange={event => update(provider.region, event.target.value)}><option value="">{provider.defaultLabel}</option><option value="global">国际站</option><option value="china">{provider.chinaLabel}</option></select></label>
            </div>
          </section>
        ))}
      </fieldset>
      <details className="local-media-advanced"><summary>高级 · 本地引擎与字幕扩展</summary>
      <fieldset disabled={!native || !environment || loading || saving}>
      {GROUPS.map(group => { const Container = group.title.includes('AutoSubs') ? 'details' : 'section'; return <Container className="local-media-group" key={group.title}>{group.title.includes('AutoSubs') ? <summary>{group.title}</summary> : <h3>{group.title}</h3>}<p>{group.detail}</p><div className="local-media-fields">{group.fields.map(([key, label, placeholder]) => <label className="voice-field" key={key}><span>{label}</span><input aria-label={label} spellCheck={false} autoComplete="off" value={draft[key] ?? environment?.media?.[key] ?? ''} placeholder={placeholder} onChange={event => update(key, event.target.value)} /><small>留空可清除已保存的覆盖配置。</small></label>)}</div></Container> })}
      </fieldset>
      </details>
      <div className="local-media-actions"><button type="submit" className="voice-primary-btn" disabled={!native || loading || saving || !Object.keys(changes).length}>{saving ? '正在保存媒体配置…' : '保存媒体配置'}</button>{Object.keys(changes).length > 0 && <span>有未保存的更改</span>}</div>
    </form>
    {error && <p role="alert" className="settings-error">{error}</p>}{notice && <p role="status" className="studio-success">{notice}</p>}
  </section>
}
