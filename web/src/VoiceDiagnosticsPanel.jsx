import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Pause, Play, RefreshCw } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import './voice-diagnostics.css'

const LEVELS = { info: '信息', warn: '提醒', error: '错误' }
const CATEGORIES = { asr: '语音识别', llm: '模型回复', tts: '语音合成', connection: '连接', response: '回复与播放' }
const duration = value => Number.isFinite(value) ? value >= 1000 ? `${(value / 1000).toFixed(2)} 秒` : `${Math.round(value)} 毫秒` : '未采集'

export default function VoiceDiagnosticsPanel({ active }) {
  const [entries, setEntries] = useState([])
  const [paused, setPaused] = useState(false)
  const [level, setLevel] = useState('all')
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const [updatedAt, setUpdatedAt] = useState(null)
  const requestRevision = useRef(0)
  useEffect(() => {
    if (!active || paused) return undefined
    const abort = new AbortController()
    const generation = ++requestRevision.current
    let timer
    const load = async () => {
      setLoading(true)
      const requestAbort = new AbortController()
      const cancelRequest = () => requestAbort.abort()
      abort.signal.addEventListener('abort', cancelRequest, { once: true })
      const timeout = setTimeout(cancelRequest, 8000)
      try {
        const response = await fetch(apiUrl('diagnostics/voice'), { signal: requestAbort.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('日志服务暂不可用，请确认本机服务已更新并连接。')
        const data = await response.json()
        if (!Array.isArray(data.entries)) throw new Error('日志数据格式异常，请重试。')
        if (!abort.signal.aborted && generation === requestRevision.current) { setEntries(data.entries.slice(-500)); setUpdatedAt(new Date()); setError('') }
      } catch (reason) {
        if (!abort.signal.aborted && generation === requestRevision.current) setError(reason.message?.startsWith('日志') ? reason.message : '无法连接或读取日志服务，请检查本机连接后重试。')
      } finally {
        clearTimeout(timeout)
        abort.signal.removeEventListener('abort', cancelRequest)
        if (!abort.signal.aborted && generation === requestRevision.current) { setLoading(false); timer = setTimeout(load, 3000) }
      }
    }
    load()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [active, paused, revision])
  const visible = useMemo(() => entries.filter(entry => (
    (level === 'all' || entry.level === level) && (category === 'all' || entry.category === category)
    && (!query.trim() || [entry.message, entry.sessionId, entry.responseId].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  )).slice().reverse(), [entries, level, category, query])
  const exportText = () => JSON.stringify({ scope: '本次网关运行 · 当前用户 · 当前筛选', exportedAt: new Date().toISOString(), entries: visible }, null, 2)
  const copy = async () => {
    try { await navigator.clipboard.writeText(exportText()); setNotice(`已复制 ${visible.length} 条诊断日志。`) }
    catch { setNotice('无法访问剪贴板，请使用导出。') }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportText()], { type: 'application/json' }))
    const link = document.createElement('a'); link.href = url; link.download = `lingora-voice-diagnostics-${Date.now()}.json`; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000); setNotice(`已导出 ${visible.length} 条诊断日志。`)
  }
  return <section className="voice-diagnostics" aria-label="语音诊断日志">
    <div className="diagnostic-heading"><div><h2>语音链路</h2><p>查看识别、回复和声音输出卡在哪一步。</p></div><span role="status" className={error ? 'diagnostic-state error' : 'diagnostic-state'}>{error ? '连接异常' : paused ? '已暂停更新' : loading && !updatedAt ? '正在连接' : updatedAt ? '实时更新 · 每 3 秒' : '等待连接'}</span></div>
    <div className="diagnostic-toolbar">
      <label>级别<select aria-label="日志级别" value={level} onChange={event => setLevel(event.target.value)}><option value="all">全部级别</option>{Object.entries(LEVELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
      <label>阶段<select aria-label="日志阶段" value={category} onChange={event => setCategory(event.target.value)}><option value="all">全部阶段</option>{Object.entries(CATEGORIES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
      <label className="diagnostic-search">搜索<input aria-label="搜索日志" value={query} onChange={event => setQuery(event.target.value)} placeholder="事件或会话编号" /></label>
      <div className="diagnostic-actions"><button type="button" onClick={() => { setPaused(value => !value); setLoading(false) }}>{paused ? <Play size={16} /> : <Pause size={16} />}{paused ? '继续' : '暂停'}</button><button type="button" disabled={loading && !paused} onClick={() => { setPaused(false); setRevision(value => value + 1) }}><RefreshCw size={16} />刷新</button><button type="button" disabled={!visible.length} onClick={copy}><Copy size={16} />复制</button><button type="button" disabled={!visible.length} onClick={download}><Download size={16} />导出</button></div>
    </div>
    {error && <p role="alert">{error} 已有日志仍保留在下方。</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="diagnostic-caption"><span>{visible.length} 条 · 最新在前</span><span>{updatedAt ? `更新于 ${updatedAt.toLocaleTimeString('zh-CN')}` : '尚未收到数据'}</span></div>
    <div className="diagnostic-list" role="region" aria-label="日志记录" tabIndex={0}>
      {!visible.length && <p className="diagnostic-empty">{loading && !updatedAt ? '正在读取日志…' : entries.length ? '没有符合筛选条件的记录。' : '还没有语音诊断记录。开始一次语音对话后，可在这里查看各阶段耗时。'}</p>}
      {visible.map(entry => <article className="diagnostic-row" key={entry.id}>
        <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString('zh-CN')}</time>
        <span className={`diagnostic-level ${entry.level}`}>{LEVELS[entry.level] || '信息'}</span>
        <div className="diagnostic-message"><strong>{entry.message}</strong><small>{CATEGORIES[entry.category] || '语音链路'}{entry.durationFrom ? ` · 距${entry.durationFrom}` : ''}</small><small>会话 {entry.sessionId || '—'}{entry.responseId ? ` · 回复 ${entry.responseId}` : ''}</small></div>
        <span className="diagnostic-duration">{duration(entry.durationMs)}</span>
      </article>)}
    </div>
    <p className="diagnostic-footnote">仅显示当前用户记录；网关最多保留最近 500 条，重启后清空。导出仅含当前筛选结果；不记录录音、对话正文、文件内容或密钥。耗时起点以每条记录说明为准。</p>
  </section>
}
