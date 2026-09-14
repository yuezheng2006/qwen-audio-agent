import { useCallback, useEffect, useRef, useState } from 'react'
import { Ellipsis, Grid2X2, List, RefreshCw, Search } from 'lucide-react'
import {
  friendlyVoiceName,
  shortTechnicalId,
  voiceServiceLabel,
  organizeVoiceProfiles,
  previewDownloadFilename,
  previewDownloadHref,
  previewUrlFor,
} from './voice-gallery.js'
import VoiceAvatar, { showVoiceAvatar, voiceIdentityText } from './VoiceAvatar.jsx'
import { apiUrl } from './app-paths.js'
import { isNativeClient } from './desktop-bridge.js'
import { filterCuratedVoiceReferences } from './voice-curated-catalog.js'

function canPreviewProvider(provider, voiceCapabilities) {
  if (voiceCapabilities?.providers?.length) {
    const row = voiceCapabilities.providers.find(item => item.id === provider)
    if (row) return Boolean(row.can_preview)
  }
  return provider === 'dashscope'
}

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error || `请求失败（${response.status}）`)
  }
  return payload
}

function AudioBars({ mode = 'idle' }) {
  return (
    <span className="audio-voice-bars" data-state={mode} aria-hidden="true">
      {[0, 1, 2, 3, 4].map(index => (
        <i key={index} style={{ '--i': index, '--bar-level': 0.35 + (index % 3) * 0.2 }} />
      ))}
    </span>
  )
}

function VoiceCardMenu({
  profile,
  name,
  busy,
  isActive,
  canPreview,
  hasPreview,
  downloadingId,
  onUseVoice,
  downloadPreview,
  onDelete,
  open,
  onOpenChange,
}) {
  const root = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onPointer = event => {
      if (!root.current?.contains(event.target)) onOpenChange(false)
    }
    const onKey = event => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onOpenChange(false)
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])

  return (
    <div className="voice-card-menu" ref={root}>
      <button
        type="button"
        className="ui-button--icon"
        aria-label={`更多操作 ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={event => {
          event.stopPropagation()
          onOpenChange(!open)
        }}
      >
        <Ellipsis size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <div className="voice-card-menu-list" role="menu" aria-label={`${name} 操作`}>
          {onUseVoice && (
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              onClick={() => {
                onOpenChange(false)
                onUseVoice(profile)
              }}
            >
              用于合成
            </button>
          )}
          {canPreview && hasPreview ? (
            <a
              role="menuitem"
              href={previewDownloadHref(profile)}
              download={previewDownloadFilename(profile)}
              aria-label={`下载 ${name} 试听`}
              aria-busy={downloadingId === profile.id}
              onClick={event => {
                downloadPreview(event, profile)
                onOpenChange(false)
              }}
            >
              {downloadingId === profile.id ? '下载中…' : '下载试听'}
            </a>
          ) : (
            <button
              type="button"
              role="menuitem"
              disabled
              aria-label={`${name} 试听未准备，无法下载`}
            >
              下载试听
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="voice-menu-danger"
            disabled={busy || isActive}
            aria-label={`删除 ${name}`}
            title={isActive ? '当前使用中的音色不能删除' : '删除本机音色'}
            onClick={() => {
              onOpenChange(false)
              onDelete(profile)
            }}
          >
            删除
          </button>
        </div>
      )}
    </div>
  )
}

export default function VoiceGallery({
  open = true,
  runtime,
  nativeGatewayReady = false,
  onModeSwitching,
  onConversationVoiceSelected,
  onUseVoice,
  onOpenClone,
}) {
  const [voiceProfiles, setVoiceProfiles] = useState([])
  const [activeVoice, setActiveVoice] = useState(null)
  const [voiceStudioAvailable, setVoiceStudioAvailable] = useState(true)
  const [voiceCapabilities, setVoiceCapabilities] = useState(null)
  const [galleryQuery, setGalleryQuery] = useState('')
  const [galleryShowAll, setGalleryShowAll] = useState(false)
  const [galleryView, setGalleryView] = useState('grid')
  const [previewingId, setPreviewingId] = useState('')
  const [previewPhase, setPreviewPhase] = useState('idle') // idle | playing
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState(null)
  const [previewRetry, setPreviewRetry] = useState(null)
  const [downloadingId, setDownloadingId] = useState('')
  const [menuOpenId, setMenuOpenId] = useState('')
  const confirmation = useRef(null)
  useEffect(() => { if (pendingDelete) { confirmation.current?.scrollIntoView({ block: 'nearest' }); confirmation.current?.focus() } }, [pendingDelete])

  const audioRef = useRef(null)
  const nativeAudioRef = useRef(null)
  const previewObjectUrlRef = useRef('')
  const playTokenRef = useRef(0)
  const previewAbort = useRef(null)

  const clearAudio = useCallback(() => {
    if (nativeAudioRef.current) { const { context, source } = nativeAudioRef.current; nativeAudioRef.current = null; if (source) { source.onended = null; try { source.stop() } catch { /* already ended */ } }; void context.close().catch(() => {}) }
    const audio = audioRef.current
    if (audio) {
      audio.onended = null
      audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    audioRef.current = null
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
      previewObjectUrlRef.current = ''
    }
  }, [])

  const stopPreview = useCallback(() => {
    playTokenRef.current += 1
    previewAbort.current?.abort()
    clearAudio()
    setPreviewingId('')
    setPreviewPhase('idle')
  }, [clearAudio])

  const refreshVoiceProfiles = useCallback(async () => {
    const [profilesResult, capsResult] = await Promise.allSettled([
      fetch(apiUrl('voice/profiles')),
      fetch(apiUrl('voice/capabilities')),
    ])
    if (profilesResult.status === 'rejected') throw profilesResult.reason
    const profilesRes = profilesResult.value
    const capsRes = capsResult.status === 'fulfilled' ? capsResult.value : null
    if (profilesRes.status === 503) {
      // A temporary outage must not erase an already confirmed mutation or
      // the last usable list. Let the caller report refresh failure separately.
      await readJson(profilesRes)
    }
    const payload = await readJson(profilesRes)
    setVoiceStudioAvailable(true)
    const profiles = (payload.profiles || []).filter(item => (
      ['ready', 'confirmed'].includes(item.status)
    ))
    setVoiceProfiles(profiles)
    setActiveVoice(payload.active || null)
    if (!capsRes || capsRes.status === 503) {
      setVoiceCapabilities(null)
    } else if (capsRes.ok) {
      setVoiceCapabilities(await capsRes.json().catch(() => null))
    }
  }, [])

  useEffect(() => {
    if (!open) return undefined
    setError('')
    let cancelled = false
    const load = async () => {
      let lastError
      for (let attempt = 0; attempt < 30 && !cancelled; attempt += 1) {
        if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 400))
        try {
          await refreshVoiceProfiles()
          if (!cancelled) setError('')
          return
        } catch (err) {
          lastError = err
        }
      }
      if (!cancelled) setError(lastError?.message || '声音库加载失败，请重试。')
    }
    load()
    return () => {
      cancelled = true
    }
  }, [open, nativeGatewayReady, runtime?.frontendMode, refreshVoiceProfiles])

  useEffect(() => {
    if (!open) stopPreview()
  }, [open, stopPreview])

  useEffect(() => () => stopPreview(), [stopPreview])

  if (!open) return null

  const visibleVoiceProfiles = (() => {
    const query = galleryQuery.trim().toLowerCase()
    const organized = organizeVoiceProfiles(voiceProfiles, { showAll: galleryShowAll })
    if (!query) return organized
    return organized.filter(profile => {
      const hay = [
        friendlyVoiceName(profile),
        profile.label,
        profile.provider,
        profile.remote_voice_id,
        ...(Array.isArray(profile.tags) ? profile.tags : []),
      ].join(' ').toLowerCase()
      return hay.includes(query)
    })
  })()
  const curatedReferences = filterCuratedVoiceReferences(galleryQuery)

  const run = async (fn) => {
    setPreviewRetry(null)
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const previewVoice = async profile => {
    if (previewingId === profile.id) { stopPreview(); return }
    stopPreview()
    const token = ++playTokenRef.current
    const controller = new AbortController()
    previewAbort.current = controller
    setPreviewingId(profile.id); setPreviewPhase('loading'); setError(''); setPreviewRetry(null)
    const fail = reason => {
      if (token !== playTokenRef.current || controller.signal.aborted) return
      setError(reason?.message || '试听播放失败，请重试。')
      setPreviewRetry(profile)
      stopPreview()
    }
    const timeout = setTimeout(() => fail(new Error('试听请求超时，请重试。')), 45000)
    try {
      let nativeContext = null
      let resumed = null
      if (isNativeClient()) {
        const Context = window.AudioContext || window.webkitAudioContext
        if (!Context) throw new Error('当前客户端不支持音频播放。')
        nativeContext = new Context()
        nativeAudioRef.current = { context: nativeContext, source: null }
        resumed = nativeContext.resume().then(() => null, reason => reason)
      }
      const cached = previewUrlFor(profile)
      const response = cached
        ? await fetch(cached, { signal: controller.signal })
        : await fetch(apiUrl('voice/preview'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile_id: profile.id }), signal: controller.signal })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || `试听读取失败（${response.status}）`)
      }
      if (response.headers.get('content-type')?.includes('text/html')) throw new Error('试听返回了网页，请检查服务连接后重试。')
      const blob = await response.blob()
      if (token !== playTokenRef.current || controller.signal.aborted) return
      if (!blob.size) throw new Error('试听文件为空，请重试。')
      if (nativeContext) {
        const resumeError = await resumed
        if (resumeError) throw resumeError
        const buffer = await nativeContext.decodeAudioData(await blob.arrayBuffer())
        if (token !== playTokenRef.current || controller.signal.aborted) return
        const source = nativeContext.createBufferSource()
        source.buffer = buffer; source.connect(nativeContext.destination)
        nativeAudioRef.current.source = source
        source.onended = () => { if (token === playTokenRef.current) stopPreview() }
        source.start(); setPreviewPhase('playing')
        if (!cached) refreshVoiceProfiles().catch(() => {})
        return
      }
      previewObjectUrlRef.current = URL.createObjectURL(blob)
      const audio = new Audio(previewObjectUrlRef.current)
      audioRef.current = audio
      audio.onended = () => { if (token === playTokenRef.current) stopPreview() }
      audio.onerror = () => fail(new Error('试听音频无法播放，请重试。'))
      await audio.play()
      if (token !== playTokenRef.current) return
      setPreviewPhase('playing')
      if (!cached) refreshVoiceProfiles().catch(() => {})
    } catch (reason) { fail(reason) } finally { clearTimeout(timeout) }
  }

  const downloadPreview = async (event, profile) => {
    event.stopPropagation()
    if (!isNativeClient()) return
    event.preventDefault()
    if (downloadingId) return
    setDownloadingId(profile.id); setError(''); setPreviewRetry(null)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 45000)
    try {
      const response = await fetch(previewDownloadHref(profile), { signal: controller.signal })
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('试听文件下载失败，请再次点击下载。')
      const blob = await response.blob()
      if (!blob.size) throw new Error('试听文件为空，无法下载。')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = previewDownloadFilename(profile)
      document.body.append(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('试听文件已交给客户端下载。')
    } catch (reason) { setError(reason.name === 'AbortError' ? '下载超时，请再次点击下载。' : reason.message) }
    finally { clearTimeout(timeout); setDownloadingId('') }
  }

  const confirmVoice = async (profile) => {
    await run(async () => {
      stopPreview()
      setNotice('')
      onModeSwitching?.(true)
      try {
        const result = await readJson(await fetch(apiUrl('voice/confirm'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile_id: profile.id, restart: false }),
        }))
        if (result.applied_to !== 'new_sessions' || result.voice_selection?.voice !== profile.remote_voice_id || result.voice_selection?.provider !== profile.provider) throw new Error('服务未确认默认音色已保存，请刷新后重试。')
        setActiveVoice({ voice: result.voice_selection.voice, provider: result.voice_selection.provider })
        setNotice('已设为对话音色，下次连接生效。不会自动开启麦克风或播放声音。')
        onConversationVoiceSelected?.(result)
        await refreshVoiceProfiles().catch(() => setError('默认音色已保存，但列表刷新失败；请刷新列表，不必再次设置。'))
      } finally { onModeSwitching?.(false) }
    })
  }

  const deleteVoice = async profile => {
    const name = friendlyVoiceName(profile)
    await run(async () => {
      const response = await fetch(apiUrl(`voice/profiles/${encodeURIComponent(profile.id)}`), {
        method: 'DELETE',
      })
      await readJson(response)
      setPendingDelete(null)
      setNotice(`已删除本机音色“${name}”，远端 Voice ID 未撤销。`)
      if (previewingId === profile.id) stopPreview()
      setVoiceProfiles(items => items.filter(item => item.id !== profile.id))
      await refreshVoiceProfiles().catch(() => setError('音色已删除，但列表刷新失败；请刷新列表，不必重复删除。'))
    })
  }

  const currentVoiceId = activeVoice?.voice || runtime?.cascade?.voice || ''
  const currentName = (() => {
    const matched = organizeVoiceProfiles(voiceProfiles, { showAll: true })
      .find(item => item.remote_voice_id === currentVoiceId && item.provider === activeVoice?.provider)
    if (matched) return friendlyVoiceName(matched)
    return currentVoiceId ? '自定义音色' : '尚未设置'
  })()

  return (
    <div className="voice-studio-body voice-gallery">
      {pendingDelete && <section ref={confirmation} tabIndex={-1} className="history-delete-confirm" aria-label="确认删除音色"><strong>删除本机音色“{friendlyVoiceName(pendingDelete)}”？</strong><p>只删除本机音色资料，不会撤销远端服务的 Voice ID。</p><div><button type="button" disabled={busy} onClick={() => setPendingDelete(null)}>取消删除</button><button type="button" disabled={busy} onClick={() => deleteVoice(pendingDelete)}>{busy ? '删除中…' : '确认删除音色'}</button></div></section>}
      {notice && <p className="studio-form-hint" role="status">{notice}</p>}
      {error && (
        <div className="voice-inline-error" role="status">
          <span>{error}</span>
          <button type="button" onClick={() => previewRetry ? previewVoice(previewRetry) : run(refreshVoiceProfiles)}>重试</button>
        </div>
      )}

      <div className="voice-gallery-heading">
        <p className="voice-gallery-meta" aria-label={currentName}>
          {showVoiceAvatar(currentName) && <VoiceAvatar name={currentName} />}
          {voiceIdentityText(currentName) ? <strong title={currentName}>{voiceIdentityText(currentName)}</strong> : null}
          {currentName === '自定义音色' && currentVoiceId && (
            <code className="voice-default-id" title={currentVoiceId}>
              {shortTechnicalId(currentVoiceId)}
            </code>
          )}
        </p>
        <div className="voice-gallery-heading-tools">
          {voiceStudioAvailable && (
            <button
              type="button"
              className="ui-button--icon"
              aria-label="刷新音色列表"
              disabled={busy}
              onClick={() => run(refreshVoiceProfiles)}
            >
              <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <div className="voice-gallery-view-toggle" role="group" aria-label="视图切换">
            <button
              type="button"
              className="ui-button--icon"
              aria-label="卡片视图"
              aria-pressed={galleryView === 'grid'}
              onClick={() => { setMenuOpenId(''); setGalleryView('grid') }}
            >
              <Grid2X2 size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ui-button--icon"
              aria-label="列表视图"
              aria-pressed={galleryView === 'list'}
              onClick={() => { setMenuOpenId(''); setGalleryView('list') }}
            >
              <List size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {(runtime?.realtimeProvider || runtime?.frontendMode) !== 'cascade' && <p className="studio-form-hint">当前为实时语音模式；设为对话音色会切换到级联语音模式。</p>}
      <p className="voice-curated-disclaimer" role="note">声音参考卡仅用于风格参考。使用真人音色前，请确认你拥有录音、克隆和发布所需的授权。</p>
      <>
          {!voiceStudioAvailable ? (
            <p className="voice-studio-note">语音工作室未启用，请到「克隆」导入音色 ID。</p>
          ) : (
            <>
              <div className="voice-gallery-toolbar">
                <label className="voice-gallery-search-wrap">
                  <Search className="voice-gallery-search-icon" size={16} strokeWidth={1.75} aria-hidden="true" />
                  <input
                    className="voice-gallery-search"
                    type="search"
                    value={galleryQuery}
                    disabled={busy}
                    placeholder="搜索音色"
                    aria-label="搜索音色"
                    onChange={event => setGalleryQuery(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="voice-gallery-draft-switch"
                  role="switch"
                  aria-checked={galleryShowAll}
                  aria-label="显示试稿样本"
                  title="显示未定稿的历史样本"
                  disabled={busy}
                  onClick={() => setGalleryShowAll(value => !value)}
                >
                  含试稿
                </button>
              </div>

              {!visibleVoiceProfiles.length && !curatedReferences.length ? (
                <div className="voice-gallery-empty" role="status">
                  {galleryQuery.trim() ? (
                    <p>没有匹配的音色。</p>
                  ) : galleryShowAll ? (
                    <p>还没有克隆音色。可到「克隆」导入，或语音说「克隆一个音色」。</p>
                  ) : (
                    <>
                      <p>暂无定稿音色。</p>
                      <button
                        type="button"
                        className="ui-button--sm"
                        disabled={busy}
                        onClick={() => setGalleryShowAll(true)}
                      >
                        打开含试稿
                      </button>
                    </>
                  )}
                </div>
              ) : (
              <div className={`voice-row-list${galleryView === 'list' ? ' list-view' : ''}`} role="list">
                {curatedReferences.map(reference => (
                  <article key={reference.id} className="voice-row voice-curated" role="listitem">
                    <VoiceAvatar name={reference.name} />
                    <div className="voice-row-copy">
                      <strong>{reference.name}</strong>
                      <small>{reference.style}</small>
                      <small className="voice-curated-source">{reference.source} · 仅展示风格卡</small>
                    </div>
                    <div className="voice-curated-actions">
                      {onOpenClone && (
                        <button type="button" className="voice-curated-link" onClick={() => onOpenClone(reference)}>
                          导入授权样本
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {visibleVoiceProfiles.map(profile => {
                  const isActive = activeVoice?.voice
                    && profile.remote_voice_id === activeVoice.voice
                    && profile.provider === (activeVoice.provider || profile.provider)
                  const hasPreview = Boolean(previewUrlFor(profile))
                  const canPreview = hasPreview || canPreviewProvider(profile.provider, voiceCapabilities)
                  const name = friendlyVoiceName(profile)
                  const isPlaying = previewingId === profile.id && previewPhase === 'playing'
                  const isLoading = previewingId === profile.id && previewPhase === 'loading'
                  return (
                    <article
                      key={profile.id}
                      className={[
                        'voice-row',
                        isActive ? 'active' : '',
                        isPlaying ? 'previewing' : '',
                      ].filter(Boolean).join(' ')}
                      role="listitem"
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <VoiceAvatar name={name}>
                        <button
                          type="button"
                          className={[
                            'voice-icon-btn',
                            'voice-play-btn',
                            isPlaying ? 'active' : '',
                          ].filter(Boolean).join(' ')}
                          disabled={(busy && !isPlaying) || !canPreview}
                          aria-label={isLoading ? `取消加载 ${name}` : isPlaying ? '停止试听' : `试听 ${name}`}
                          aria-busy={isLoading}
                          title={canPreview ? (isPlaying ? '停止' : '试听') : '当前音色不支持试听'}
                          onClick={event => {
                            event.stopPropagation()
                            previewVoice(profile)
                          }}
                        >
                          {isLoading ? <span aria-hidden="true">…</span> : isPlaying ? (
                            <AudioBars mode="playing" />
                          ) : (
                            <span className="voice-play-icon" aria-hidden="true" />
                          )}
                        </button>
                      </VoiceAvatar>
                      <div className="voice-row-main">
                        <div className="voice-row-name">
                          <span title={name}>{name}</span>
                          {isActive && <em>对话默认</em>}
                      </div>
                        <div className="voice-row-provider">
                          {voiceServiceLabel(profile.provider)}
                          {profile.personaId && (
                            <span className="voice-persona-badge">
                              {profile.personaId === 'fengge' ? '峰哥案例' : profile.personaId === 'luoyonghao' ? '罗永浩案例' : '人格案例'}
                            </span>
                          )}
                        </div>
                        <div className="voice-row-meta">
                          {Array.isArray(profile.styleTags) && profile.styleTags.length > 0 && (
                            <span className="voice-style-tags">{profile.styleTags.slice(0, 3).join(' · ')}</span>
                          )}
                          {isLoading ? '正在读取试听，可取消或切换音色' : isPlaying ? (
                            <span className="voice-row-wave"><AudioBars mode="playing" /> 正在试听</span>
                          ) : canPreview
                            ? (hasPreview ? '可试听 · 可下载' : '可试听 · 首次点击生成')
                            : '当前音色不支持试听'}
                        </div>
                      </div>
                      <VoiceCardMenu
                        profile={profile}
                        name={name}
                        busy={busy}
                        isActive={isActive}
                        canPreview={canPreview}
                        hasPreview={hasPreview}
                        downloadingId={downloadingId}
                        onUseVoice={onUseVoice ? next => { stopPreview(); onUseVoice(next) } : undefined}
                        downloadPreview={downloadPreview}
                        onDelete={setPendingDelete}
                        open={menuOpenId === profile.id}
                        onOpenChange={next => setMenuOpenId(next ? profile.id : '')}
                      />
                      {!isActive && (
                        <div className="voice-row-actions">
                          <button
                            type="button"
                            className="voice-select-btn"
                            disabled={busy}
                            onClick={event => {
                              event.stopPropagation()
                              confirmVoice(profile)
                            }}
                          >
                            设为对话音色
                          </button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
              )}
            </>
          )}
      </>
    </div>
  )
}
