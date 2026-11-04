import { useEffect, useRef, useState } from 'react'
import './transcription-panel.css'
import { readTranscriptionDraft, saveTranscriptionDraft, TRANSCRIPTION_DRAFT_KEY } from './transcription-draft.js'
import DictationPanel from './DictationPanel.jsx'
import TranscriptionComparison from './TranscriptionComparison.jsx'
import TranscriptStudy from './TranscriptStudy.jsx'
import { FileAudio, FileText, Upload, X } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import { transcriptSrt, transcriptText, transcriptVtt, validateSubtitleEdits, layoutSubtitles } from './transcription-export.js'

async function readJson(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `请求失败（${response.status}）`)
  return data
}

export default function TranscriptionPanel({ open, onOpenSettings, initialScene = 'transcribe' }) {
  const [scene, setScene] = useState('transcribe')
  useEffect(() => { if (open) setScene(initialScene === 'dictation' ? 'dictation' : 'transcribe') }, [open, initialScene])
  const requestEpoch = useRef(0)
  const [restored] = useState(() => {
    try { return readTranscriptionDraft(window.localStorage) } catch { return { draft: null, error: '本机存储不可用，请下载文稿和笔记保存。' } }
  })
  const [storageNotice, setStorageNotice] = useState(restored.error)
  const [study, setStudy] = useState(restored.draft?.study || { notes: [], draft: '', anchor: null })
  const [readiness, setReadiness] = useState(null)
  const [checking, setChecking] = useState(false)
  const [maxChars, setMaxChars] = useState(20)
  const [maxLines, setMaxLines] = useState(2)
  const [layoutNotice, setLayoutNotice] = useState('')
  const [provider, setProvider] = useState('configured')
  const [model, setModel] = useState('small')
  const [diarize, setDiarize] = useState(false)
  const [allowDownload, setAllowDownload] = useState(false)
  const [availability, setAvailability] = useState(null)
  const [check, setCheck] = useState(0)
  const [edits, setEdits] = useState(restored.draft?.edits || null)
  const [completed, setCompleted] = useState(restored.draft?.completed || null)
  const submittedName = useRef('')
  const submittedFile = useRef(null)
  const [file, setFile] = useState(null)
  const [sourceMode, setSourceMode] = useState('file')
  const [sourceUrl, setSourceUrl] = useState('')
  const [language, setLanguage] = useState('auto')
  const [job, setJob] = useState(null)
  const [history, setHistory] = useState([])
  const [historyError, setHistoryError] = useState('')
  const [historyRevision, setHistoryRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [copyNotice, setCopyNotice] = useState('')
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    fetch(apiUrl('media/jobs?mode=transcribe&limit=20'), { signal: controller.signal, cache: 'no-store' })
      .then(readJson).then(result => { if (!controller.signal.aborted) { setHistory(result.jobs || []); setHistoryError('') } })
      .catch(error => { if (!controller.signal.aborted) setHistoryError(error.message) })
    return () => controller.abort()
  }, [open, historyRevision, job?.id, job?.status])
  useEffect(() => {
    if (!open || provider !== 'autosubs') return
    let live = true
    setAvailability(null)
    fetch(apiUrl('media/transcription/providers')).then(readJson).then(result => { if (live) setAvailability(result.providers?.find(item => item.id === 'autosubs') || { installed: false, message: '服务未提供 AutoSubs 状态。' }) }).catch(error => { if (live) setAvailability({ installed: false, message: error.message }) })
    return () => { live = false }
  }, [open, provider, check])
  useEffect(() => {
    if (job?.status !== 'completed') return
    setLayoutNotice('')
    setStudy({ notes: [], draft: '', anchor: null })
    setEdits(structuredClone(job.transcript?.segments || []))
    setCompleted({ id: job.id, transcript: job.transcript, filename: submittedName.current, file: submittedFile.current })
  }, [job?.id, job?.status, job?.transcript])
  useEffect(() => {
    if (!completed) return
    try {
      saveTranscriptionDraft(window.localStorage, completed, edits || [], study)
      setStorageNotice('文稿、校对和笔记已保存在此浏览器。')
    } catch (reason) { setStorageNotice(reason.message || '本机保存失败，请下载文稿与笔记。') }
  }, [completed, edits, study])
  const clearDraft = () => {
    try {
      window.localStorage.removeItem(TRANSCRIPTION_DRAFT_KEY)
      setCompleted(null); setEdits(null); setStudy({ notes: [], draft: '', anchor: null }); setJob(null)
      setStorageNotice('已清除本机转录草稿。')
    } catch { setStorageNotice('无法清除本机草稿，请检查浏览器存储权限。') }
  }
  const active = busy || checking || ['queued', 'running'].includes(job?.status)
  const openHistory = async entry => {
    if (active) return
    const epoch = ++requestEpoch.current
    setBusy(true); setError('')
    try {
      const result = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(entry.id)}`), { cache: 'no-store' }))
      if (requestEpoch.current !== epoch) return
      submittedName.current = result.job.filename || '历史转录'
      submittedFile.current = null
      setJob(result.job)
    } catch (error) { if (requestEpoch.current === epoch) setError(error.message) }
    finally { if (requestEpoch.current === epoch) setBusy(false) }
  }
  const refreshJob = async id => {
    const result = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(id)}`), { cache: 'no-store' }))
    setJob(result.job)
    setError('')
  }

  useEffect(() => {
    if (!job?.id || !['queued', 'running'].includes(job.status)) return undefined
    let cancelled = false
    const epoch = requestEpoch.current
    let pending = false
    const timer = setInterval(async () => {
      if (pending) return
      pending = true
      try {
        const result = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(job.id)}`), { cache: 'no-store' }))
        if (!cancelled && requestEpoch.current === epoch) { setJob(result.job); setError('') }
      } catch (err) { if (!cancelled && requestEpoch.current === epoch) setError(err.message) }
      finally { pending = false }
    }, 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [job?.id, job?.status, job?.transcript?.segments])

  useEffect(() => { setReadiness(null) }, [provider, sourceMode, allowDownload])
  const checkReadiness = async () => {
    setChecking(true)
    setReadiness(null)
    try {
      const result = await readJson(await fetch(apiUrl('media/transcription/readiness'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, sourceMode, allowModelDownload: allowDownload }),
      }))
      setReadiness(result)
      return result.canSubmit === true
    } finally { setChecking(false) }
  }
  const submit = async event => {
    event.preventDefault()
    if ((!file && !(sourceMode === 'url' && sourceUrl.trim())) || active) return
    setBusy(true); setError(''); setJob(null); setCopyNotice('')
    try {
      if (!await checkReadiness()) return
      const asset = sourceMode === 'url'
        ? await readJson(await fetch(apiUrl('media/assets/from-url'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: sourceUrl.trim() }) }))
        : await readJson(await fetch(apiUrl('media/assets'), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Media-Filename': encodeURIComponent(file.name) }, body: file }))
      const result = await readJson(await fetch(apiUrl('media/jobs'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'transcribe', filename: sourceMode === 'file' ? file.name : '在线视频', source_ref: asset.source_ref, source_language: language, transcription_options: { provider, ...(provider === 'autosubs' ? { model, diarize, allowModelDownload: allowDownload } : {}) } }),
      }))
      submittedName.current = asset.filename || (sourceMode === 'file' ? file?.name : '') || '在线视频'
      submittedFile.current = sourceMode === 'file' ? file : null
      setJob(result.job)
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  const chooseFile = next => {
    if (!next || active) return
    if (!/\.(mp4|mov|mkv|webm|avi|mp3|wav|m4a|ogg)$/i.test(next.name)) { setError('请选择支持的视频或音频格式。'); return }
    if (!next.size || next.size > 256 * 1024 * 1024) { setError('请选择非空且不超过 256 MB 的媒体文件。'); return }
    requestEpoch.current += 1
    setFile(next); setSourceMode('file'); setJob(null); setError(''); setCopyNotice('')
  }
  const editedTranscript = { ...completed?.transcript, segments: edits || completed?.transcript?.segments || [] }
  const text = transcriptText(editedTranscript)
  const editError = edits ? validateSubtitleEdits(edits) : ''
  const srt = editError ? '' : transcriptSrt(editedTranscript)
  const vtt = editError ? '' : transcriptVtt(editedTranscript)
  const updateSegment = (index, field, value) => setEdits(current => current.map((item, position) => position === index ? { ...item, [field]: value, words: undefined } : item))
  const cancel = async () => { try { setBusy(true); const result = await readJson(await fetch(apiUrl(`media/jobs/${job.id}/cancel`), { method: 'POST' })); requestEpoch.current += 1; setJob(result.job) } catch (err) { setError(err.message) } finally { setBusy(false) } }
  const download = (content, extension) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `${completed?.filename?.replace(/\.[^.]+$/, '') || '转录结果'}.${extension}`
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div hidden={!open} className="voice-studio-body media-workspace-body lingora-transcription">
    <TranscriptionComparison />
    <div className="transcription-source-tabs" aria-label="转录场景"><button type="button" aria-pressed={scene === 'transcribe'} className={scene === 'transcribe' ? 'active' : ''} onClick={() => setScene('transcribe')}>音视频转录</button><button type="button" aria-pressed={scene === 'dictation'} className={scene === 'dictation' ? 'active' : ''} onClick={() => setScene('dictation')}>专业语音输入</button></div>
    <DictationPanel open={open && scene === 'dictation'} />
    <div hidden={scene !== 'transcribe'}>
    <div className="transcription-intro"><p>把音视频整理成文稿和字幕。</p><span>选择素材 → 识别 → 校对与导出</span><small className="transcription-source-note">支持本地音视频文件，也可粘贴 YouTube 链接直接导入。正在播放的会议、播客或无字幕视频，到实时翻译把音源选成「播放内容」。文件转录不监听系统声音。</small></div>
    <div className="transcription-workspace">
    <aside className="transcription-source">
    <h3><FileAudio size={18} /> 转录素材</h3>
    <div className="transcription-source-tabs" role="tablist" aria-label="素材来源"><button type="button" role="tab" disabled={active} aria-selected={sourceMode === 'file'} className={sourceMode === 'file' ? 'active' : ''} onClick={() => setSourceMode('file')}>本地文件</button><button type="button" role="tab" disabled={active} aria-selected={sourceMode === 'url'} className={sourceMode === 'url' ? 'active' : ''} onClick={() => setSourceMode('url')}>在线视频</button></div>
    <form className="media-job-form" onSubmit={submit}>
      <fieldset disabled={active} className="media-job-fields-group">
        {sourceMode === 'file' ? <label className={`media-dropzone${dragging ? ' is-dragging' : ''}`} onDragOver={event => { event.preventDefault(); if (!active) setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files?.[0]) }}>
          <Upload size={24} aria-hidden="true" />
          <input type="file" aria-label="选择转录媒体" accept=".mp4,.mov,.mkv,.webm,.avi,.mp3,.wav,.m4a,.ogg" onChange={event => {
            chooseFile(event.target.files?.[0]); event.target.value = ''
          }} />
          <span>{file?.name || '点击选择，或拖入音视频'}</span>
          <small>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB · 点击更换素材` : 'MP3、WAV、M4A、MP4 等 · 最大 256 MB'}</small>
        </label> : <label className="voice-field"><span>YouTube 视频链接</span><input type="url" value={sourceUrl} onChange={event => { setSourceUrl(event.target.value); setJob(null); setError('') }} placeholder="https://www.youtube.com/watch?v=…" /><small>客户端使用 yt-dlp 下载后自动交给 FFmpeg；不支持播放列表。</small></label>}
        {file && <button type="button" className="studio-quiet-button transcription-remove" onClick={() => { requestEpoch.current += 1; setFile(null); setJob(null); setError(''); setCopyNotice('') }}><X size={16} />移除素材</button>}
        <label className="voice-field"><span>识别语言</span><select value={language} onChange={event => setLanguage(event.target.value)}><option value="auto">自动识别</option><option value="zh-CN">中文</option><option value="en">英语</option></select></label>
        <details className="transcription-advanced"><summary>高级扩展（可选）{provider === 'autosubs' ? ' · 已选择 AutoSubs' : provider === 'mlx-whisper' ? ' · 已选择 Mac 本地识别' : provider === 'faster-whisper' ? ' · 已选择本地服务' : ''}</summary><p>长视频可选择 Mac 本地 mlx-whisper，模型缓存后无需上传音频。</p><label className="voice-field"><span>转录引擎</span><select aria-label="转录引擎" value={provider} onChange={event => setProvider(event.target.value)}><option value="configured">当前配置的识别服务</option><option value="mlx-whisper">mlx-whisper · Mac 本地</option><option value="faster-whisper">faster-whisper · 本地服务</option><option value="autosubs">AutoSubs · 本地字幕</option></select></label>
        {provider === 'autosubs' && <div><p role="status">{availability?.message || '正在检查 AutoSubs 程序…'}</p><button type="button" onClick={() => setCheck(value => value + 1)}>重新检查 AutoSubs</button><label className="voice-field"><span>AutoSubs 模型</span><input value={model} onChange={event => setModel(event.target.value)} placeholder="small" /></label><label><input type="checkbox" checked={diarize} onChange={event => setDiarize(event.target.checked)} />区分说话人（可能需要额外模型）</label><label><input type="checkbox" checked={allowDownload} onChange={event => setAllowDownload(event.target.checked)} />允许 AutoSubs 在模型缺失时自动下载（可能较大）</label><p>当前适配器不能可靠核验模型缓存或保证禁止隐式下载，需要明确允许下载才能使用 AutoSubs。</p></div>}
        </details>
      </fieldset>
      <div className="transcription-submit"><p>{active ? '任务处理中，结果会自动更新' : (sourceMode === 'file' ? Boolean(file) : Boolean(sourceUrl.trim())) ? '素材已选好，可以开始转录' : sourceMode === 'url' ? '粘贴一个视频链接即可开始' : '先添加一份音视频素材'}</p>
      <button type="submit" className="voice-primary-btn" disabled={active || (sourceMode === 'file' ? !file : !sourceUrl.trim()) || (provider === 'autosubs' && (!availability?.installed || !model.trim() || !allowDownload))}>{busy ? '提交中…' : active ? '正在转录…' : sourceMode === 'url' ? '下载并开始转录' : '开始转录'}</button></div>
    </form>
    <section className="transcription-readiness" aria-label="转录环境检查">
      <button type="button" disabled={active || checking} onClick={() => checkReadiness().catch(err => setError(err.message))}>{checking ? '正在检查环境…' : '检查环境 / 修复后重试'}</button>
      {readiness && <><p role="status">{readiness.canSubmit ? '基础检查通过，可以尝试转录；模型与识别效果尚未验证。' : '请完成以下准备，素材和设置已保留。'}</p><ul>{readiness.checks.map(item => <li key={item.id}><strong>{item.status === 'blocked' ? '待处理：' : item.status === 'passed' ? '已检查：' : '待验证：'}{item.message}</strong>{item.action && <p>{item.action}</p>}</li>)}</ul>{!readiness.canSubmit && onOpenSettings && <button type="button" onClick={onOpenSettings}>打开设置处理缺项</button>}</>}
    </section>
    <p className="transcription-privacy">文件提交到当前服务处理。使用在线识别时，需要先配置对应服务。</p>
    </aside>
    <div className="transcription-output">
    <details className="transcription-history">
      <summary>最近转录任务{history.length ? ` · ${history.length}` : ''}</summary>
      <p>任务记录保存在当前服务。重启后可查看已完成文稿；中断任务不会自动重试。校对和笔记仍保存在此浏览器。</p>
      <button type="button" disabled={active} onClick={() => setHistoryRevision(value => value + 1)}>刷新任务记录</button>
      {historyError ? <p role="status">暂时无法读取任务记录：{historyError}</p> : history.length === 0 ? <p>还没有已保存的转录任务。</p> : <ul>{history.map(entry => <li key={entry.id}>
        <button type="button" disabled={active} onClick={() => openHistory(entry)}><span>{entry.filename || '转录任务'}</span><small>{entry.errorCode === 'media_job_interrupted' ? '已中断' : ({ completed: '已完成', failed: '失败', cancelled: '已取消', queued: '等待中', running: '处理中', paused: '已暂停' }[entry.status] || entry.status)} · {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}</small></button>
      </li>)}</ul>}
    </details>
    <aside className="transcription-draft-status"><p role="status">{storageNotice}</p><small>仅自动保存最近一次结果到当前浏览器；不保存原始录音。同一浏览器使用者可访问，重要内容请另行下载。</small>{(completed || restored.error) && <button type="button" disabled={active} onClick={clearDraft}>清除本机转录草稿</button>}</aside>
    {(busy || ['queued', 'running'].includes(job?.status)) && <div className="transcription-task-state" role="status"><strong>{checking ? '正在检查转录环境…' : busy && !job ? (sourceMode === 'url' ? '正在下载并提交素材…' : '正在上传并提交素材…') : job?.status === 'queued' ? '任务已提交，等待识别' : ({ inspect: '正在检查素材', extract_audio: '正在提取音轨', transcribe_aligned: '正在识别语音并生成字幕' }[job?.currentPhase] || '正在识别音视频')}</strong><p>结果会自动更新，关闭窗口后可从最近任务重新打开。</p></div>}
    {job?.id && ['queued', 'running'].includes(job.status) && <button type="button" disabled={busy} onClick={cancel}>取消转录</button>}
    {error && <p className="settings-error" role="alert">{error}{job?.id && active && <button type="button" className="studio-quiet-button" onClick={() => refreshJob(job.id).catch(err => setError(err.message))}>重新检查转录状态</button>}</p>}
    {job?.status === 'cancelled' && <p role="status">转录任务已取消，可以重新提交。</p>}
    {job?.status === 'failed' && <p className="settings-error" role="alert">{typeof job.error === 'string' ? job.error : job.error?.message || '转录失败，请检查识别服务后重试。'}</p>}
    {completed && <section className="transcription-result">
      <p className="studio-form-hint">{job?.id === completed.id && job?.status === 'completed' ? '本次转录结果' : '上次已完成的字幕，校对内容仍保留'}{completed.filename ? ` · ${completed.filename}` : ''}</p>
      <div className="transcription-result-heading"><h3><FileText size={18} />转录结果</h3>{text && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopyNotice('文稿已复制') } catch { setCopyNotice('无法复制，请下载文稿') } }}>复制文稿</button>}</div>
      {copyNotice && <p role="status">{copyNotice}</p>}
      <TranscriptStudy study={study} onStudyChange={setStudy} open={open} key={completed.id} file={completed.file} filename={completed.filename} segments={editedTranscript.segments} download={download} />
      <details className="transcription-layout-options"><summary>字幕排版设置</summary>
      <fieldset className="subtitle-layout"><legend>字幕排版</legend><label>每行最多字数<input aria-label="每行最多字数" type="number" min="4" max="80" value={maxChars} onChange={event => setMaxChars(Number(event.target.value))} /></label><label>每条最多行数<select aria-label="每条最多行数" value={maxLines} onChange={event => setMaxLines(Number(event.target.value))}>{[1,2,3,4].map(value => <option key={value} value={value}>{value} 行</option>)}</select></label><button type="button" onClick={() => { try { const result = layoutSubtitles(edits || [], { maxChars, maxLines }); setEdits(result.segments); setLayoutNotice(result.warnings.join(' ') || '已按原始词级时间或整句边界完成排版。') } catch (error) { setLayoutNotice(error.message) } }}>应用字幕排版</button><p>有词级时间时，按字数、行数和最长 6 秒分段；没有词级时间时只换行并保留整句时间，不猜测新时间。超过行数会提示校对，不截断文字。</p></fieldset></details>
      {layoutNotice && <p role="status">{layoutNotice}</p>}
      {edits?.length > 0 && <details><summary>校对字幕（{edits.length} 条）</summary><p>时间单位为秒。修改只保留在当前页面，导出后保存；修改句子后清除过时的词级对齐。</p>{edits.map((segment, index) => <fieldset key={segment.id || index}><legend>字幕 {index + 1}</legend><label>开始秒<input type="number" step="0.001" aria-label={`字幕 ${index + 1} 开始秒`} value={Number.isFinite(segment.startMs) ? segment.startMs / 1000 : ''} onChange={event => updateSegment(index, 'startMs', event.target.value === '' ? NaN : Number(event.target.value) * 1000)} /></label><label>结束秒<input type="number" step="0.001" aria-label={`字幕 ${index + 1} 结束秒`} value={Number.isFinite(segment.endMs) ? segment.endMs / 1000 : ''} onChange={event => updateSegment(index, 'endMs', event.target.value === '' ? NaN : Number(event.target.value) * 1000)} /></label><label>说话人<input aria-label={`字幕 ${index + 1} 说话人`} value={segment.speakerId || ''} onChange={event => updateSegment(index, 'speakerId', event.target.value)} /></label><textarea aria-label={`字幕 ${index + 1} 文字`} value={segment.text} onChange={event => updateSegment(index, 'text', event.target.value)} /></fieldset>)}</details>}
      {editError && <p role="alert">{editError}</p>}
      {text ? <><textarea className="studio-script-editor" aria-label="转录文稿" readOnly value={text} rows={10} /><div className="row-actions"><button type="button" className="studio-quiet-button" onClick={() => download(text, 'txt')}>下载 TXT 文稿</button><button type="button" className="studio-quiet-button" disabled={!srt} onClick={() => download(srt, 'srt')}>下载 SRT 字幕</button><button type="button" className="studio-quiet-button" disabled={!vtt} onClick={() => download(vtt, 'vtt')}>下载 VTT 字幕</button><button type="button" className="studio-quiet-button" disabled={Boolean(editError)} onClick={() => download(JSON.stringify(editedTranscript, null, 2), 'json')}>下载 JSON 字幕</button></div></> : <p>未识别到文字，请检查音频内容或更换识别引擎。</p>}
      <p className="studio-form-hint">字幕时间取自识别结果。引擎未提供逐句时间戳时，只能得到整段时间区间，需要校对后再用于视频字幕。{text && !srt ? '当前结果缺少有效时间信息，只能导出文稿。' : ''}</p>
    </section>}
    {!job && !busy && <div className="transcription-empty"><FileText size={32} aria-hidden="true" /><h3>在这里校对你的内容</h3><p>识别完成后查看文稿、调整字幕时间，并导出文件。</p><div><span>TXT 文稿</span><span>SRT / VTT 字幕</span></div></div>}
    </div>
    </div>
    </div>
  </div>
}
