import { useEffect, useRef, useState } from 'react'

function timestamp(ms) {
  const seconds = Math.floor(ms / 1000)
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export default function TranscriptStudy({ open, file, segments, filename, download, study, onStudyChange }) {
  const player = useRef(null)
  const [source, setSource] = useState('')
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState(0)
  const { draft, notes, anchor } = study
  const setDraft = draft => onStudyChange(current => ({ ...current, draft }))
  const setAnchor = anchor => onStudyChange(current => ({ ...current, anchor }))
  const setNotes = updater => onStudyChange(current => ({ ...current, notes: updater(current.notes) }))
  const [error, setError] = useState('')
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setSource(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  useEffect(() => { if (!open) player.current?.pause() }, [open])
  const valid = segment => Number.isFinite(segment.startMs) && segment.startMs >= 0 && Number.isFinite(segment.endMs) && segment.endMs > segment.startMs
  const seek = async ms => {
    if (!player.current) return
    try {
      player.current.currentTime = ms / 1000
      await player.current.play()
      setError('')
    } catch { setError('无法播放这份素材，请确认浏览器支持该音视频格式。') }
  }
  const filtered = segments.filter(segment => String(segment.text).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const exportNotes = () => download(`# ${filename || '转录学习'}\n\n${notes.map(note => `## ${timestamp(note.startMs)}\n\n${note.quote.split('\n').map(line => `> ${line}`).join('\n')}\n\n${note.text}`).join('\n\n')}\n`, 'notes.md')
  return <section className="transcript-study" aria-label="转录学习">
    <h3>回听与笔记</h3>
    {source ? <video ref={player} src={source} controls preload="metadata" aria-label="原始素材播放器" onTimeUpdate={event => setPosition(event.currentTarget.currentTime * 1000)} onError={() => setError('浏览器无法播放此格式，文稿和笔记仍可使用。')} /> : <p>原始录音未保存在浏览器中。仍可搜索文稿和记笔记；需要回听时请重新选择原始素材并转录。</p>}
    {error && <p role="alert">{error}</p>}
    <label>搜索文稿<input type="search" aria-label="搜索文稿" value={query} onChange={event => setQuery(event.target.value)} /></label>
    <p role="status">找到 {filtered.length} 条，共 {segments.length} 条</p>
    <div className="transcript-study-segments">{filtered.map((segment, index) => <article key={`${segment.id || index}-${segment.startMs}`} className={valid(segment) && position >= segment.startMs && position < segment.endMs ? 'is-current' : ''}>
      <button type="button" disabled={!source || !valid(segment)} onClick={() => seek(segment.startMs)} aria-label={`回听 ${valid(segment) ? timestamp(segment.startMs) : '时间无效'}`}>{valid(segment) ? timestamp(segment.startMs) : '时间无效'}</button>
      <p>{segment.text}</p>
      <button type="button" disabled={!valid(segment)} onClick={() => setAnchor({ startMs: segment.startMs, quote: segment.text })}>记笔记</button>
    </article>)}</div>
    {anchor && <div className="transcript-study-draft"><p>记录于 {timestamp(anchor.startMs)} · {anchor.quote}</p><textarea aria-label="学习笔记" value={draft} onChange={event => setDraft(event.target.value)} placeholder="写下你的理解…" /><button type="button" disabled={!draft.trim()} onClick={() => { setNotes(current => [...current, { ...anchor, text: draft.trim() }]); setDraft(''); setAnchor(null) }}>保存笔记</button></div>}
    {notes.length > 0 && <><ol>{notes.map((note, index) => <li key={index}><button type="button" disabled={!source} onClick={() => seek(note.startMs)}>{timestamp(note.startMs)}</button><p>{note.text}</p><button type="button" aria-label={`删除笔记 ${index + 1}`} onClick={() => setNotes(current => current.filter((_, i) => i !== index))}>删除</button></li>)}</ol><button type="button" onClick={exportNotes}>下载学习笔记</button></>}
    <small>最近一次结果与笔记自动保存在此浏览器；完成新转录会替换，请先下载重要内容。回听使用字幕现有时间，整段时间不能保证定位到具体句子。</small>
  </section>
}
