import { useCallback, useEffect, useRef, useState } from 'react'
import './reading-panel.css'
import { readingAudioFilename } from './reading-audio-download.js'
import WereadReaderPanel from './WereadReaderPanel.jsx'
import {
  cursorFor,
  fileToBase64,
  organizeBooks,
} from './reading-library.js'
import { apiUrl } from './app-paths.js'
import { isNativeClient } from './desktop-bridge.js'

const TABS = [
  ['shelf', '我的书架'],
  ['import', '导入书籍'],
  ['weread', '微信读书'],
]

async function readJson(response) {
  const resolved = await response
  const payload = await resolved.json().catch(() => ({}))
  if (!resolved.ok) {
    throw new Error(payload.error || `请求失败（${resolved.status}）`)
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
}) {
  const [tab, setTab] = useState(initialTab)
  const [shelves, setShelves] = useState([])
  const [cursors, setCursors] = useState([])
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [audioDownload, setAudioDownload] = useState(null)
  const [paste, setPaste] = useState('')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const audioRef = useRef(null)
  const nativePlaybackRef = useRef(null)
  const objectUrlRef = useRef('')
  const playbackChapterRef = useRef(null)
  const playRequestRef = useRef(0)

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
    setShelves(organizeBooks(payload))
    setCursors(payload.cursors || [])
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

  useEffect(() => () => stopAudio(), [stopAudio])
  useEffect(() => { if (!open || tab !== 'shelf') stopAudio() }, [open, tab, stopAudio])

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

  const speakChapter = async (chapter) => {
    if (!chapter?.id) return
    setBusy(true)
    setError('')
    stopAudio()
    const requestToken = playRequestRef.current
    let nativeContext = null
    let playbackStarted = false
    try {
      // Unlock while still in the click gesture, before fetching chapter audio.
      if (isNativeClient()) {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
        if (!AudioContext) throw new Error('当前客户端不支持音频播放，请下载本章音频。')
        nativeContext = new AudioContext()
        nativePlaybackRef.current = { context: nativeContext, source: null }
        await nativeContext.resume()
        if (requestToken !== playRequestRef.current) return
      }
      if (voiceSessionActive) {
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
        body: JSON.stringify({ content_id: chapter.id, title: chapter.title }),
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || `朗读失败（${response.status}）`)
      }
      const blob = await response.blob()
      const filename = await readingAudioFilename(blob, chapter.title)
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
    if (!/\.(md|markdown|txt|pdf|docx)$/i.test(file.name)) { setError('请选择 Markdown、TXT、PDF 或 DOCX 文件。'); return }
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

  if (!open) return null

  return (
    <div className={embedded ? "voice-studio-body reading-embedded" : "settings-drawer reading-drawer"} role={embedded ? undefined : "dialog"} aria-label="有声读物">
      <div className={embedded ? "reading-content" : "settings-panel settings-panel-wide"}>
        {!embedded && <header>
          <h2>阅读</h2>
          <button className="ghost" onClick={() => { stopAudio(); onClose?.() }} disabled={busy}>
            关闭
          </button>
        </header>}
        <div className="reading-intro"><h2>有声读物</h2><p className="hint">
          把书放进书架，选择章节开始朗读；生成后可在线播放或下载
          {voiceSessionActive ? ' · 语音会话已开，可被打断' : ' · 无需开麦也可听'}
        </p></div>
        <div className="reading-howto" role="note">
          <strong>三步开始</strong>
          <span><b>1</b> 导入书籍</span><span><b>2</b> 打开书架</span><span><b>3</b> 点击章节右侧“朗读”</span>
        </div>
        <div className="reading-voice-note" role="status">
          <span className="reading-voice-note-mark" aria-hidden="true">◉</span>
          <span><strong>朗读声音</strong><small>跟随“声音库”里设置的默认对话音色；需要更换声音时，先到声音库设置默认音色。</small></span>
        </div>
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
        {error && <p className="settings-error" role="alert">{error}</p>}

        {tab === 'shelf' && (
          <section>
            {!selected && (
              <ul className="memory-list">
                {shelves.map(book => (
                  <li key={book.slug}>
                    <div>
                      <b>{book.title}</b>
                      <span>{book.chapterCount} 章</span>
                    </div>
                    <button className="ghost" type="button" onClick={() => { stopAudio(); setSelected(book) }}>
                      打开
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {selected && (
              <>
                <div className="weread-current-book">
                  <div>
                    <b>{selected.title}</b>
                    <small>{selected.chapterCount} 章</small>
                  </div>
                  <div className="weread-row-actions">
                    {voiceSessionActive && (
                      <>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('pause')}>暂停</button>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('resume')}>继续</button>
                        <button className="ghost" type="button" disabled={busy} onClick={() => controlReader('stop')}>停止</button>
                      </>
                    )}
                    <button className="ghost" type="button" onClick={() => { stopAudio(); setSelected(null) }}>返回</button>
                  </div>
                </div>
                <ul className="memory-list">
                  {selected.chapters.map(chapter => {
                    const cursor = cursorFor(cursors, chapter.id)
                    return (
                      <li key={chapter.id}>
                        <div>
                          <b>{chapter.title}</b>
                          <span>
                            {chapter.relativePath || ''}
                            {cursor ? ` · 进度 ${cursor.index}/${cursor.total || '?'}` : ''}
                          </span>
                        </div>
                        <button
                          className="ghost"
                          type="button"
                          disabled={busy}
                          onClick={() => speakChapter(chapter)}
                        >
                          {cursor ? '续听' : '朗读'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
            {!shelves.length && (
              <div className="empty-memories"><h3>书架还是空的</h3><p>先导入一篇文章或一本短书，系统会按章节整理，之后每章都能单独朗读和下载。</p><button type="button" className="voice-primary-btn" onClick={() => setTab('import')}>开始导入</button></div>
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
          <section className="reading-import"><h3>导入书籍</h3><p className="hint">选择一种方式即可：粘贴正文、选择本地文件，或填写网页链接。导入完成后会自动出现在“我的书架”。</p>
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
              <span>本地文件（md / txt / pdf / docx，最大 5 MB）</span>
              <input
                aria-label="导入书籍文件"
                accept=".md,.markdown,.txt,.pdf,.docx"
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
