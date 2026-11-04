import { useMemo, useState } from 'react'
import './idea-inbox.css'

const array = value => Array.isArray(value) ? value : []

export default function IdeaInboxPanel({ onOpenSettings }) {
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const size = useMemo(() => file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : '', [file])

  const analyze = async event => {
    event.preventDefault()
    if (!file) return
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/speech/idea-inbox', {
        method: 'POST',
        headers: { 'content-type': file.type || (file.name.toLowerCase().endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav') },
        body: file,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || `分析失败（${response.status}）`)
      setResult(payload.result)
    } catch (cause) { setError(cause?.message || String(cause)) }
    finally { setBusy(false) }
  }

  const copy = async () => {
    const r = result || {}
    const lines = [
      '# 口述需求卡',
      '', '## 摘要', r.summary || '',
      '', '## 本次待办', ...array(r.in_scope).map(item => `- ${item}`),
      '', '## 暂缓 / 本次不做', ...array(r.deferred).map(item => `- ${item}`),
      '', '## 修改边界', ...array(r.boundaries).map(item => `- ${item}`),
      '', '## 未来灵感', ...array(r.future_ideas).map(item => `- ${item}`),
      '', '## 待确认', ...array(r.open_questions).map(item => `- ${item}`),
      '', '## 忠实转录', r.transcript || '',
      '', '## 判断依据', ...array(r.evidence).map(item => `- 原话：${item.quote}\n  判断：${item.decision}\n  理由：${item.reason}`),
    ]
    await navigator.clipboard.writeText(lines.join('\n'))
    setNotice('需求卡已复制，可以粘贴到 Notion 或 Coding Agent。')
  }

  return <section className="idea-inbox-page">
    <header className="idea-inbox-heading"><div><span>LING STUDIO · MING AUDIO</span><h2>口喷需求收件箱</h2><p>先把想法说出来，再核对 AI 有没有听懂“这个先别做”。</p></div>
      <button type="button" className="ui-button" onClick={() => onOpenSettings?.('connection')}>配置 Ling Studio</button>
    </header>
    <form className="idea-inbox-upload" onSubmit={analyze}>
      <label className="idea-inbox-drop"><input type="file" accept="audio/wav,audio/mpeg,audio/mp3,.wav,.mp3" onChange={event => { setFile(event.target.files?.[0] || null); setResult(null); setError(''); setNotice('') }} />
        <strong>{file ? file.name : '选择或拖入一段语音'}</strong><span>{file ? `${size} · ${file.type || '音频'}` : '支持 WAV / MP3，最长 60 分钟；单次最多 24 MB'}</span>
      </label>
      <button className="ui-button--primary" type="submit" disabled={!file || busy}>{busy ? '正在转录并整理…' : '分析语音'}</button>
      <small>音频会发送至 Ling Studio 的 Ming-3.0-audio-flash API 处理。</small>
    </form>
    {error && <p className="idea-inbox-error" role="alert">{error}</p>}
    {notice && <p className="idea-inbox-notice" role="status">{notice}</p>}
    {result && <div className="idea-inbox-result">
      <header><div><span>需求卡 · Ming-3.0-audio-flash</span><h3>{result.summary || '语音需求整理'}</h3></div><button type="button" className="ui-button--primary" onClick={copy}>复制需求卡</button></header>
      <div className="idea-inbox-columns">
        <section className="idea-inbox-scope"><h4><span>01</span>本次待办</h4><ul>{array(result.in_scope).map((x,i)=><li key={i}>{x}</li>)}</ul></section>
        <section className="idea-inbox-deferred"><h4><span>02</span>暂缓 / 本次不做</h4><ul>{array(result.deferred).map((x,i)=><li key={i}>{x}</li>)}</ul></section>
        <section className="idea-inbox-boundaries"><h4><span>03</span>修改边界</h4><ul>{array(result.boundaries).map((x,i)=><li key={i}>{x}</li>)}</ul></section>
        <section className="idea-inbox-future"><h4><span>04</span>未来灵感</h4><ul>{array(result.future_ideas).map((x,i)=><li key={i}>{x}</li>)}</ul></section>
        <section className="idea-inbox-questions"><h4><span>05</span>待确认</h4><ul>{array(result.open_questions).map((x,i)=><li key={i}>{x}</li>)}</ul></section>
      </div>
      <details><summary>查看完整转录</summary><p className="idea-inbox-transcript">{result.transcript || '没有转录文本'}</p></details>
      <details><summary>核对关键判断</summary><ul>{array(result.evidence).map((x,i)=><li key={i}><blockquote>{x.quote}</blockquote><strong>{x.decision}</strong><p>{x.reason}</p></li>)}</ul></details>
      <p className="idea-inbox-review">结果是草稿。核对转录、专有名词和范围后，再交给 Coding Agent。</p>
    </div>}
  </section>
}
