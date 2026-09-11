import { useRef, useState } from 'react'
import { configureNativeServices, isNativeClient, readNativeEnvironment } from './desktop-bridge.js'
import LocalAgentStatusPanel from './LocalAgentStatusPanel.jsx'

const SERVICES = [
  ['DASHSCOPE_API_KEY', '阿里云百炼', '实时语音、云端配音和声音克隆'],
  ['FISH_API_KEY', 'Fish Audio', '已接入的声音服务'],
  ['MINIMAX_API_KEY', 'MiniMax', '已接入的声音服务'],
  ['LISTENHUB_API_KEY', 'ListenHub', '已接入的声音服务'],
]

export default function EnvironmentPanel({ environment, onEnvironmentChange, onRefresh, healthRevision, children }) {
  const environmentSection = useRef(null)
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const native = isNativeClient()
  const refresh = async () => {
    setBusy(true); setError('')
    try { if (native) onEnvironmentChange?.(await readNativeEnvironment()); onRefresh?.() }
    catch (reason) { setError(String(reason?.message || reason)) }
    finally { setBusy(false) }
  }
  const save = async event => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const next = await configureNativeServices(draft)
      onEnvironmentChange?.(next); setDraft({})
      setMessage('配置已保存在本机。正在运行的服务需重启后生效。')

    } catch (reason) { setError(String(reason?.message || reason)) }
    finally { setBusy(false) }
  }
  return <div className="environment-panel">
    <div className="catalogue-heading"><p>本地功能随客户端准备；云端服务由你选择并配置。</p><button className="catalogue-refresh" type="button" onClick={() => environmentSection.current?.scrollIntoView({ block: 'start' })}>本机与服务配置 ↓</button><button className="catalogue-refresh" disabled={busy} onClick={refresh}>{busy ? '检查中…' : '重新检查'}</button></div>
    {!native && <p className="studio-form-hint">网页版不管理本机环境。请打开聆界桌面客户端管理本机运行环境和服务配置。</p>}
    {error && <p className="settings-error" role="alert">{error}</p>}
    {message && <p className="studio-success" role="status">{message}</p>}
    {children}
    <section className="catalogue-panel environment-runtime" ref={environmentSection}>
      <header className="catalogue-panel-header"><strong>本机运行环境</strong><span>{native ? environment ? '已完成检查' : '等待检查' : '请在客户端查看'}</span></header>
      <div className="environment-checks">
        {[
          ['运行时与服务依赖', environment?.runtimeReady, '随安装包提供，无需自行安装 Node.js'],
          ['中文系统朗读', environment?.localSpeech, '需已安装 macOS 中文音色，无需密钥，音频在本机生成'],
          ['音视频处理', environment?.ffmpeg && environment?.ffprobe, '内置 FFmpeg 与媒体检查工具'],
          ['在线视频导入', environment?.ytDlp && environment?.python, '使用 yt-dlp 下载 YouTube 媒体，再交给 FFmpeg 转录；仅在桌面客户端启用'],
        ].map(([label, ready, detail]) => <div className="environment-check" key={label}><div><strong>{label}</strong><small>{detail}</small></div><span className={`catalogue-badge${ready ? ' available' : ''}`}>{!native || !environment ? '未检查' : ready ? '已就绪' : '未就绪'}</span></div>)}
      </div>
      <p className="environment-note">系统音色在「工作室」选择，录音与裁剪在「克隆」使用。神经网络声音克隆、语音识别与翻译还需要对应模型或语音服务，不会自动使用云端账户。</p>
    </section>
    <LocalAgentStatusPanel healthRevision={healthRevision} configDirectory={environment?.dataDirectory || environment?.configDirectory} />
    <form className="catalogue-panel environment-services" onSubmit={save}>
      <header className="catalogue-panel-header"><strong>第三方服务（选填）</strong><span>密钥仅保存到本机配置</span></header>
      <div className="environment-fields">
        {SERVICES.map(([key, label, detail]) => <label className="voice-field" key={key}><span>{label} · {environment?.services?.[key] ? '已配置' : '未配置'}</span><input type="password" autoComplete="new-password" spellCheck={false} disabled={!native || busy} value={draft[key] || ''} onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} placeholder={environment?.services?.[key] ? '已配置，留空保持原密钥' : `填写 ${label} API 密钥`} /><small className="voice-field-hint">{detail}</small></label>)}
        <button type="submit" className="voice-primary-btn" disabled={!native || busy || !Object.values(draft).some(value => value.trim())}>{busy ? '保存中…' : '保存服务配置'}</button>
      </div>
    </form>
  </div>
}
