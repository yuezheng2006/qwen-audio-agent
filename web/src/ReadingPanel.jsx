import { useCallback, useEffect, useRef, useState } from 'react'
import { Play, Upload } from 'lucide-react'
import './reading-panel.css'
import { readingAudioFilename, triggerBlobDownload } from './reading-audio-download.js'
import WereadReaderPanel from './WereadReaderPanel.jsx'
import {
  cursorFor,
  estimateListenMinutes,
  fileToBase64,
  generatedCount,
  organizeBooks,
  remainingChapters,
} from './reading-library.js'
import { apiUrl } from './app-paths.js'
import { isNativeClient } from './desktop-bridge.js'
import { Button, Select } from './ui/index.js'
import { friendlyVoiceName, recommendedVoiceProfiles } from './voice-gallery.js'

const TABS = [
  ['shelf', '我的书架'],
  ['import', '导入'],
  ['weread', '微信读书'],
]

async function readJson(response) {
  const resolved = await response
  const payload = await resolved.json().catch(() => ({}))
  if (!resolved.ok) {
    throw new Error(payload.error || `请求失败（${response.status}）`)
  }
  return payload
}

export default function ReadingPanel({
  open,
  embedded = false,
  onClose,
  initialTab = 'shelf',
  voiceSessionActive = false,
  liveProgress = null,
  nativeEnvironment = null,
  onOpenGallery,
}) {
  const [tab, setTab] = useState(initialTab)
  const [shelves, setShelves] = useState([])
  const [cursors, setCursors] = useState([])
  const [selected, setSelected] = useState(null)
  const [activeChapterId, setActiveChapterId] = useState('')
  const [chapterPreview, setChapterPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [audioDownload, setAudioDownload] = useState(null)
  const [paste, setPaste] = useState('')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const [profiles, setProfiles] = useState([])
  const [selectedProfile, setSelectedProfile] = useState(null)
  const audioRef = useRef(null)
  const nativePlaybackRef = useRef(null)
  const objectUrlRef = useRef('')
  const playbackChapterRef = useRef(null)
  const playRequestRef = useRef(0)
  const jobRef = useRef(0)

  const stopAudio = useCallback(() => {
    playRequestRef.current += 1
    const native = nativePlaybackRef.current
    nativePlaybackRef.current = null
    if (native) { if (native.source) { native.source.onended = null; try { native.source.stop() } catch { /* Source may still be waiting for context resume. */ } } native.context.close().catch(() => {}) }
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = ''
    }
    playbackChapterRef.current = null
    setAudioDownload(null)
    setSpeaking(false)
  }, [])

  const refreshBooks = useCallback(async () => {
    const payload = await readJson(await fetch(apiUrl('content/books')))
    const next = organizeBooks(payload)
    setShelves(next)
    setCursors(payload.cursors || [])
    return next
  }, [])

  useEffect(() => {
    if (!open) return undefined
    setError('')
    let cancelled = false
    refreshBooks().catch(err => {
      if (!cancelled) setError(err.message)
    })
    return () => {
      cancelled = true
    }
  }, [open, initialTab, refreshBooks])

  useEffect(() => {
    if (!selected?.slug) return
    const next = shelves.find(book => book.slug === selected.slug)
    if (next) setSelected(next)
  }, [shelves, selected?.slug])

  useEffect(() => () => stopAudio(), [stopAudio])
  useEffect(() => { if (!open || tab !== 'shelf') { stopAudio(); jobRef.current += 1; setJob(null) } }, [open, tab, stopAudio])

  useEffect(() => {
    const contentId = liveProgress?.contentId || liveProgress?.content_id
    if (!contentId) return
    setCursors(current => {
      const next = (current || []).filter(item => item.contentId !== contentId)
      next.push({
        contentId,
        index: liveProgress.index,
        total: liveProgress.total,
        title: liveProgress.title,
      })
      return next
    })
  }, [liveProgress])

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
      .then(response => response.ok ? response.json() : { profiles: [], active: {} })
      .then(payload => {
        if (cancelled) return
        const nextProfiles = recommendedVoiceProfiles(payload.profiles || [])
          .filter(profile => ['ready', 'confirmed'].includes(profile.status))
        setProfiles(nextProfiles)
        const activeId = payload.active?.voice
        const active = nextProfiles.find(profile => profile.remote_voice_id === activeId)
        setSelectedProfile(current => nextProfiles.find(profile => profile.id === current?.id) || active || nextProfiles[0] || null)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    if (!selected?.chapters?.length) {
      setActiveChapterId('')
      setChapterPreview('')
      return
    }
    if (!selected.chapters.some(chapter => chapter.id === activeChapterId)) {
      const resumed = selected.chapters.find(chapter => cursorFor(cursors, chapter.id))
      setActiveChapterId((resumed || selected.chapters[0]).id)
    }
  }, [selected, activeChapterId, cursors])

  useEffect(() => {
    if (!open || !activeChapterId) return undefined
    let cancelled = false
    fetch(apiUrl(`content/chapter/${activeChapterId}`))
      .then(response => response.ok ? response.json() : null)
      .then(payload => {
        if (!cancelled) setChapterPreview(payload?.text || '')
      })
      .catch(() => {
        if (!cancelled) setChapterPreview('')
      })
    return () => { cancelled = true }
  }, [open, activeChapterId])

  const saveCursor = async (chapter, index = 0, total = 1, bookSlug = selected?.slug) => {
    await fetch(apiUrl('content/progress'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentId: chapter.id,
        bookSlug,
        index,
        total,
        title: chapter.title,
      }),
    }).catch(() => {})
  }

  const speakChapter = async (chapter, { play = true, regenerate = false } = {}) => {
    if (!chapter?.id) return
    setBusy(true)
    setError('')
    if (play) stopAudio()
    const requestToken = playRequestRef.current
    let nativeContext = null
    let playbackStarted = false
    try {
      if (play && isNativeClient()) {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
        if (!AudioContext) throw new Error('当前客户端不支持音频播放，请下载本章音频。')
        nativeContext = new AudioContext()
        nativePlaybackRef.current = { context: nativeContext, source: null }
        await nativeContext.resume()
        if (requestToken !== playRequestRef.current) return
      }
      if (play && voiceSessionActive) {
        const control = await fetch(apiUrl('content/control'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'start_read',
            content_id: chapter.id,
            offset: cursorFor(cursors, chapter.id)?.index || 0,
          }),
        })
        if (control.ok) {
          await saveCursor(chapter, cursorFor(cursors, chapter.id)?.index || 0)
          setSpeaking(true)
          return
        }
      }
      const response = await fetch(apiUrl('content/speak'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content_id: chapter.id,
          title: chapter.title,
          regenerate,
          voice: selectedProfile?.remote_voice_id || undefined,
        }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || `朗读失败（${response.status}）`)
      }
      const blob = await response.blob()
      const filename = await readingAudioFilename(blob, chapter.title)
      await refreshBooks().catch(() => {})
      if (!play) return
      if (requestToken !== playRequestRef.current || !audioRef.current) return
      const href = URL.createObjectURL(blob)
      objectUrlRef.current = href
      setAudioDownload({ href, filename, chapterTitle: chapter.title, chapterId: chapter.id })
      if (nativeContext) {
        const context = nativeContext
        try {
          const buffer = await context.decodeAudioData(await blob.arrayBuffer())
          if (requestToken !== playRequestRef.current) { await context.close(); return }
          const source = context.createBufferSource()
          source.buffer = buffer
          source.connect(context.destination)
          nativePlaybackRef.current = { context, source }
          source.onended = () => {
            nativePlaybackRef.current = null
            setSpeaking(false)
            context.close().catch(() => {})
            saveCursor(chapter, 1, 1, selected?.slug).then(() => refreshBooks()).catch(err => setError(err.message))
          }
          if (requestToken !== playRequestRef.current) return
          source.start()
          playbackStarted = true
          setSpeaking(true)
          return
        } catch (err) { context.close().catch(() => {}); throw err }
      }
      audioRef.current.src = href
      setSpeaking(true)
      playbackChapterRef.current = { chapter, bookSlug: selected?.slug }
      await audioRef.current.play()
    } catch (err) {
      setError(err.message)
      setSpeaking(false)
    } finally {
      if (nativeContext && !playbackStarted) {
        if (nativePlaybackRef.current?.context === nativeContext) nativePlaybackRef.current = null
        nativeContext.close().catch(() => {})
      }
      setBusy(false)
    }
  }

  const generateRemaining = async () => {
    if (!selected) return
    const pending = remainingChapters(selected)
    if (!pending.length) return
    const token = jobRef.current + 1
    jobRef.current = token
    setError('')
    try {
      for (let index = 0; index < pending.length; index += 1) {
        if (jobRef.current !== token) return
        const chapter = pending[index]
        setJob({ current: index + 1, total: pending.length, title: chapter.title })
        setActiveChapterId(chapter.id)
        await speakChapter(chapter, { play: false })
        if (jobRef.current !== token) return
      }
    } finally {
      if (jobRef.current === token) setJob(null)
    }
  }

  const downloadReadyChapter = async (chapter) => {
    setError('')
    try {
      const response = await fetch(apiUrl(`content/audio/${chapter.id}`))
      if (!response.ok) throw new Error('本章还没有生成音频')
      const blob = await response.blob()
      triggerBlobDownload(blob, await readingAudioFilename(blob, chapter.title))
    } catch (err) {
      setError(err.message)
    }
  }

  const exportBook = async (format) => {
    if (!selected?.slug) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(apiUrl('content/export'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: selected.slug, format }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || `导出失败（${response.status}）`)
      }
      const blob = await response.blob()
      const filename = format === 'm4b'
        ? `${selected.title || '有声读物'}.m4b`
        : format === 'wav' || format === 'book'
          ? `${selected.title || '有声读物'}.wav`
          : `${selected.title || '有声读物'}.zip`
      triggerBlobDownload(blob, filename)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const controlReader = async (action) => {
    setBusy(true)
    try {
      await readJson(await fetch(apiUrl('content/control'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      }))
      if (action === 'stop') stopAudio()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const importPayload = async (body) => {
    setBusy(true)
    setError('')
    try {
      await readJson(await fetch(apiUrl('content/import'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }))
      setPaste('')
      setUrl('')
      setTitle('')
      setTab('shelf')
      await refreshBooks()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const importPaste = () => importPayload({
    title: title || '粘贴长文',
    markdown: paste,
  })

  const importUrl = () => importPayload({
    title: title || '',
    url,
  })

  const importFile = async (file) => {
    if (!file) return
    if (!/\.(md|markdown|txt|pdf|docx|epub)$/i.test(file.name)) { setError('请选择 Markdown、TXT、PDF、DOCX 或 EPUB 文件。'); return }
    if (!file.size || file.size > 5 * 1024 * 1024) { setError('请选择非空且不超过 5 MB 的文件。'); return }
    const isText = /\.(md|markdown|txt)$/i.test(file.name)
    if (isText) {
      const markdown = await file.text()
      return importPayload({ title: title || file.name, markdown })
    }
    const fileBase64 = await fileToBase64(file)
    return importPayload({
      title: title || file.name.replace(/\.[^.]+$/, ''),
      fileName: file.name,
      fileBase64,
    })
  }

  const onDropFiles = event => {
    event.preventDefault()
    setDropActive(false)
    const file = event.dataTransfer?.files?.[0]
    importFile(file).catch(err => setError(err.message))
  }

  if (!open) return null

  const activeChapter = selected?.chapters?.find(chapter => chapter.id === activeChapterId) || null
  const generated = selected ? generatedCount(selected) : 0
  const remaining = selected ? remainingChapters(selected).length : 0
  const voiceOptions = profiles.map(profile => ({
    value: profile.id,
    label: friendlyVoiceName(profile),
  }))

  return (
    <div className={embedded ? "voice-studio-body reading-embedded" : "settings-drawer reading-drawer"} role={embedded ? undefined : "dialog"} aria-label="有声读物">
      <div className={embedded ? "reading-content" : "settings-panel settings-panel-wide"}>
        {!embedded && <header>
          <h2>阅读</h2>
          <button className="ghost" onClick={() => { stopAudio(); onClose?.() }} disabled={busy}>
            关闭
          </button>
        </header>}
        <div className="reading-toolbar">
          <div className="weread-tabs" role="tablist" aria-label="有声读物功能">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'active' : ''}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="reading-voice-picker">
            <Select
              aria-label="朗读音色"
              value={selectedProfile?.id || ''}
              onValueChange={value => setSelectedProfile(profiles.find(profile => profile.id === value) || null)}
              options={voiceOptions}
              placeholder="默认音色"
              disabled={!voiceOptions.length}
            />
            {onOpenGallery && <Button size="sm" onClick={onOpenGallery}>声音库</Button>}
            {!voiceOptions.length && nativeEnvironment && !nativeEnvironment.services?.DASHSCOPE_API_KEY && !nativeEnvironment.services?.LISTENHUB_API_KEY && (
              <span className="hint">生成需要先配置语音服务。</span>
            )}
          </div>
        </div>
        {error && <p className="settings-error" role="alert">{error}</p>}
        {job && <p className="reading-job" role="status">正在生成 {job.current}/{job.total} · {job.title}</p>}

        {tab === 'shelf' && (
          <section className="reading-shelf">
            {!selected && !shelves.length && (
              <div className="empty-memories reading-empty">
                <h3>书架还是空的</h3>
                <p>导入 Markdown、TXT、PDF、DOCX 或 EPUB。系统按章节拆开，长文会分句合成，生成后可逐章、ZIP、整书 WAV 或 M4B 导出。</p>
                <Button variant="primary" onClick={() => setTab('import')}>导入第一本书</Button>
              </div>
            )}
            {!selected && Boolean(shelves.length) && (
              <ul className="memory-list reading-books">
                {shelves.map(book => (
                  <li key={book.slug}>
                    <div>
                      <b>{book.title}</b>
                      <span>{book.chapterCount} 章 · 已生成 {generatedCount(book)}{book.chapters?.[0]?.bytes ? ` · 约 ${estimateListenMinutes(book.chapters.reduce((sum, chapter) => sum + (chapter.bytes || 0), 0))} 分钟` : ''}</span>
                    </div>
                    <button className="ghost" type="button" onClick={() => { stopAudio(); setSelected(book) }}>
                      打开
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {selected && (
              <div className="reading-book">
                <div className="weread-current-book">
                  <div>
                    <b>{selected.title}</b>
                    <small>{selected.chapterCount} 章 · 已生成 {generated}{remaining ? ` · 待生成 ${remaining}` : ''}</small>
                  </div>
                  <div className="weread-row-actions">
                    {voiceSessionActive && (
                      <>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('pause')}>暂停</button>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('resume')}>继续</button>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('stop')}>停止</button>
                      </>
                    )}
                    <button className="ghost" type="button" disabled={busy || !remaining} onClick={generateRemaining}>生成剩余章节</button>
                    <button className="ghost" type="button" disabled={busy || !generated} onClick={() => exportBook('zip')}>导出已生成音频</button>
                    <button className="ghost" type="button" disabled={busy || !generated || remaining > 0} onClick={() => exportBook('wav')}>下载整书 WAV</button>
                    <button className="ghost" type="button" disabled={busy || !generated || remaining > 0} onClick={() => exportBook('m4b')}>下载 M4B 有声书</button>
                    <button className="ghost" type="button" onClick={() => { stopAudio(); setSelected(null) }}>返回</button>
                  </div>
                </div>
                <div className="reading-book-layout">
                  <ul className="memory-list reading-chapters">
                    {selected.chapters.map(chapter => {
                      const cursor = cursorFor(cursors, chapter.id)
                      const ready = Boolean(chapter.audio?.ready)
                      return (
                        <li key={chapter.id} data-active={chapter.id === activeChapterId ? 'true' : undefined}>
                          <button type="button" className="reading-chapter-select" onClick={() => setActiveChapterId(chapter.id)}>
                            <b>{chapter.title}</b>
                            <span>
                              {ready ? '已生成' : '待生成'}
                              {chapter.bytes ? ` · 约 ${estimateListenMinutes(chapter.bytes)} 分钟` : ''}
                              {cursor ? ` · 进度 ${cursor.index}/${cursor.total || '?'}` : ''}
                            </span>
                          </button>
                          {ready && (
                            <button className="ghost" type="button" onClick={() => downloadReadyChapter(chapter)}>下载</button>
                          )}
                          <button
                            className="ghost"
                            type="button"
                            disabled={busy}
                            onClick={() => { setActiveChapterId(chapter.id); speakChapter(chapter) }}
                          >
                            {cursor ? '续听' : '朗读'}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <div className="reading-stage">
                    {activeChapter && (
                      <>
                        <div className="reading-stage-heading">
                          <strong>{activeChapter.title}</strong>
                          <span>{activeChapter.audio?.ready ? '已生成，可直接播放或重新生成' : '预览正文，确认后再生成'}</span>
                        </div>
                        <pre className="reading-preview">{chapterPreview || '正在载入章节…'}</pre>
                        <div className="reading-stage-actions">
                          <Button variant="primary" disabled={busy} onClick={() => speakChapter(activeChapter)}>
                            <Play size={16} fill="currentColor" /> {activeChapter.audio?.ready ? '播放本章' : '生成并播放'}
                          </Button>
                          {activeChapter.audio?.ready && (
                            <Button disabled={busy} onClick={() => speakChapter(activeChapter, { regenerate: true })}>重新生成</Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div className="reading-player" hidden={!speaking && !audioDownload}><audio
              ref={audioRef}
              className="weread-audio"
              controls
              onError={() => { setSpeaking(false); setError('音频播放失败，可下载本章音频后使用本机播放器打开。') }}
              onEnded={async () => {
                setSpeaking(false)
                const played = playbackChapterRef.current
                playbackChapterRef.current = null
                if (played) { await saveCursor(played.chapter, 1, 1, played.bookSlug); await refreshBooks().catch(err => setError(err.message)) }
              }}
            />
            {audioDownload && <div className="reading-audio-download"><span>已生成：{audioDownload.chapterTitle}</span><a href={audioDownload.href} download={audioDownload.filename}>下载本章音频</a></div>}
            {speaking && isNativeClient() && !voiceSessionActive && <button type="button" className="ghost" onClick={stopAudio}>停止本章播放</button>}
            {speaking && !voiceSessionActive && (
              <p className="hint">正在播放当前章节</p>
            )}</div>
          </section>
        )}

        {tab === 'import' && (
          <section
            className={`reading-import${dropActive ? ' is-drop' : ''}`}
            onDragEnter={event => { event.preventDefault(); setDropActive(true) }}
            onDragOver={event => { event.preventDefault(); setDropActive(true) }}
            onDragLeave={event => { if (event.currentTarget === event.target) setDropActive(false) }}
            onDrop={onDropFiles}
          >
            <div className="reading-dropzone">
              <Upload size={20} aria-hidden="true" />
              <strong>把书拖到这里</strong>
              <p>支持 Markdown、TXT、PDF、DOCX，最大 5 MB。导入后按标题或「第 X 章」拆章。</p>
            </div>
            <label className="voice-field">
              <span>标题（可选）</span>
              <input
                value={title}
                disabled={busy}
                onChange={event => setTitle(event.target.value)}
                placeholder="夜话"
              />
            </label>
            <label className="voice-field">
              <span>粘贴长文</span>
              <textarea
                rows={8}
                value={paste}
                disabled={busy}
                onChange={event => setPaste(event.target.value)}
                placeholder="Markdown 或纯文本"
              />
            </label>
            <div className="row-actions">
              <button
                className="voice-primary-btn"
                type="button"
                disabled={busy || !paste.trim()}
                onClick={importPaste}
              >
                导入粘贴
              </button>
            </div>
            <details className="reading-link-import"><summary>从网页链接导入</summary><p className="hint">适合可直接访问的文章页面，实际提取结果以导入后内容为准。</p><label className="voice-field">
              <span>网页 URL</span>
              <input
                value={url}
                disabled={busy}
                onChange={event => setUrl(event.target.value)}
                placeholder="https://"
              />
            </label>
            <div className="row-actions">
              <button
                className="ghost"
                type="button"
                disabled={busy || !url.trim()}
                onClick={importUrl}
              >
                导入链接
              </button>
            </div></details>
            <label className="voice-field">
              <span>本地文件（md / txt / pdf / docx / epub，最大 5 MB）</span>
              <input
                aria-label="导入书籍文件"
                accept=".md,.markdown,.txt,.pdf,.docx,.epub"
                type="file"
                disabled={busy}
                onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; importFile(file).catch(err => setError(err.message)) }}
              />
            </label>
          </section>
        )}

        {tab === 'weread' && (
          <WereadReaderPanel
            open
            embedded
            persistToShelf
            onPersisted={refreshBooks}
            onClose={onClose}
          />
        )}
      </div>
      {!embedded && <button
        type="button"
        className="settings-backdrop"
        aria-label="关闭阅读"
        onClick={() => { stopAudio(); onClose?.() }}
      />}
    </div>
  )
}
