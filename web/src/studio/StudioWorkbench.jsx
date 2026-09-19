import { useEffect, useRef, useState } from 'react'
import { synthesizeNativeSpeech } from '../desktop-bridge.js'
import { apiUrl } from '../app-paths.js'
import {
  friendlyVoiceName,
  isStudioReadyProfile,
  recommendedVoiceProfiles,
  voiceServiceLabel,
} from '../voice-gallery.js'
import VoiceAvatar from '../VoiceAvatar.jsx'
import {
  Button,
  Divider,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
  Icon,
  Label,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  ScrollAreaRoot,
  Select,
  ShinyText,
  SpotlightCard,
  useMediaQuery,
} from '../ui/index.js'
import HistoryRecords from './HistoryRecords.jsx'
import {
  STUDIO_OVERLAY_HISTORY_QUERY,
  blobFromBase64,
  createHistoryRecord,
  dropHistoryRecord,
  shouldRevealStudioHistory,
  speakSourceFromHistory,
} from './synthesis-history.js'
import { useSynthesisHistory } from './use-synthesis-history.js'
import {
  TTS_SPEED_OPTIONS,
  TTS_TONE_OPTIONS,
  composeTtsStyle,
  ttsStyleSelectOptions,
} from '../../../shared/tts-style.mjs'

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return payload
}

export default function StudioWorkbench({ open, nativeEnvironment, runtime, nativeGatewayReady, preferredProfile, onOpenGallery, onOpenClone, demoDraft }) {
  const [profiles, setProfiles] = useState([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [selectedProfile, setSelectedProfile] = useState(null)
  useEffect(() => {
    if (preferredProfile && isStudioReadyProfile(preferredProfile)) setSelectedProfile(preferredProfile)
  }, [preferredProfile])
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const [ttsSpeed, setTtsSpeed] = useState('normal')
  const [ttsTone, setTtsTone] = useState('default')
  const [ttsExtra, setTtsExtra] = useState('')
  const appliedDemo = useRef(null)
  useEffect(() => {
    if (!demoDraft?.id || appliedDemo.current === demoDraft.id) return
    appliedDemo.current = demoDraft.id
    setText(current => current ? `${current}\n\n${demoDraft.text}` : demoDraft.text)
  }, [demoDraft])
  const { history, setHistory, historyReady } = useSynthesisHistory()
  const [historyFilter, setHistoryFilter] = useState('all')
  const [historyOpen, setHistoryOpen] = useState(false)
  const overlayHistory = useMediaQuery(STUDIO_OVERLAY_HISTORY_QUERY)
  useEffect(() => {
    if (historyReady && history.length && shouldRevealStudioHistory()) setHistoryOpen(true)
  }, [historyReady])
  useEffect(() => {
    if (!open) setHistoryOpen(false)
  }, [open])
  const workbenchRef = useRef(null)
  useEffect(() => {
    if (!open || !workbenchRef.current) return undefined
    const element = workbenchRef.current
    const measure = () => {
      const workspace = element.closest('.workspace-voice-studio')
      const rail = document.querySelector('.app-rail')?.getBoundingClientRect()
      const box = element.getBoundingClientRect()
      const gap = Number.parseFloat(getComputedStyle(element).getPropertyValue('--layout-page-padding-block-end')) || 32
      let bottom = visualViewport?.height || innerHeight
      if (workspace) {
        const area = workspace.getBoundingClientRect()
        const pad = Number.parseFloat(getComputedStyle(workspace).paddingBottom) || 0
        bottom = Math.min(bottom, area.bottom - pad)
      }
      if (rail && rail.top > innerHeight / 2) bottom = Math.min(bottom, rail.top)
      element.style.setProperty('--studio-viewport-room', `${Math.max(240, bottom - box.top - gap)}px`)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (element.parentElement) observer.observe(element.parentElement)
    window.addEventListener('resize', measure)
    visualViewport?.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      visualViewport?.removeEventListener('resize', measure)
    }
  }, [open])
  const importRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setLoadingProfiles(true)
    const loadProfiles = async () => {
      if (nativeEnvironment?.localSpeech && !nativeEnvironment.services?.DASHSCOPE_API_KEY && !nativeEnvironment.services?.LISTENHUB_API_KEY) { setLoadingProfiles(false); return }
      let lastError
      for (let attempt = 0; attempt < 30 && !cancelled; attempt += 1) {
        if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 400))
        try {
          const response = await fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
          if (!response.ok) throw new Error(`声音库请求失败（${response.status}）`)
          const payload = await response.json()
          if (cancelled) return
          const nextProfiles = recommendedVoiceProfiles(payload.profiles || [])
            .filter(isStudioReadyProfile)
          setProfiles(nextProfiles)
          setLoadingProfiles(false)
          const activeId = payload.active?.voice
          const active = nextProfiles.find(profile => profile.remote_voice_id === activeId)
          setSelectedProfile(current => nextProfiles.find(profile => profile.id === current?.id) || active || null)
          setError('')
          return
        } catch (loadError) {
          lastError = loadError
        }
      }
      if (!cancelled) { setLoadingProfiles(false); setError(lastError?.message || '声音库加载失败，请重试。') }
    }
    loadProfiles()
    return () => { cancelled = true }
  }, [open, runtime?.frontendMode, nativeGatewayReady, nativeEnvironment])

  const localProfile = { id: 'lingora-system-voice', label: '系统中文音色', provider: 'macos-say' }
  const availableProfiles = nativeEnvironment?.localSpeech ? [localProfile, ...profiles] : profiles
  const effectiveProfile = selectedProfile || (nativeEnvironment?.localSpeech ? localProfile : null)
  const visibleProfiles = availableProfiles.filter(profile => {
    const value = [friendlyVoiceName(profile), profile.provider, profile.label]
      .join(' ')
      .toLowerCase()
    return value.includes(query.trim().toLowerCase())
  })
  const selectedName = effectiveProfile ? friendlyVoiceName(effectiveProfile) : (
    (runtime?.cascade?.voiceLabel || runtime?.realtimeVoiceLabel)
      ? friendlyVoiceName({ label: runtime?.cascade?.voiceLabel || runtime?.realtimeVoiceLabel })
      : runtime?.cascade?.voice ? '自定义音色' : '未选择声音'
  )

  const resolveSpeakProfile = source => (
    availableProfiles.find(profile => profile.id === source?.profileId)
    || availableProfiles.find(profile => friendlyVoiceName(profile) === source?.voice)
    || effectiveProfile
  )

  const applySpeakRecord = item => {
    const source = speakSourceFromHistory(item)
    const profile = resolveSpeakProfile(source)
    setText(source.text)
    if (profile) setSelectedProfile(profile)
    return { text: source.text, profile }
  }

  const generateAudio = async (source) => {
    const draft = String(source?.text ?? text).trim()
    const profile = source?.profile || effectiveProfile
    if (!draft || !profile || busy) return
    setBusy(true)
    setError('')
    try {
      const appendRecord = (blob, id) => {
        if (!blob) throw new Error('生成音频失败，未返回可播放的声音。')
        const record = createHistoryRecord({
          id,
          kind: 'speak',
          text: draft,
          voice: friendlyVoiceName(profile),
          blob,
          profileId: profile.id,
        })
        setHistoryOpen(shouldRevealStudioHistory())
        setHistory(current => [record, ...current])
      }
      if (profile.provider === 'macos-say') {
        appendRecord(await synthesizeNativeSpeech(draft), crypto.randomUUID())
        return
      }
      const style = composeTtsStyle({ speed: ttsSpeed, tone: ttsTone, extra: ttsExtra })
      const response = await fetch(apiUrl('voice/narrate'), {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: draft,
          profile_id: profile.id,
          voice: profile.remote_voice_id,
          style: {
            speed: style.speedId,
            tone: style.toneId,
            extra: style.extra,
          },
        }),
      })
      const payload = await readJson(response)
      appendRecord(blobFromBase64(payload.audio_base64), `${Date.now()}-${Math.random()}`)
    } catch (err) {
      setError(err?.message || '生成音频失败，请检查声音配置。')
    } finally {
      setBusy(false)
    }
  }

  const downloadGeneratedAudio = async (url, id) => {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`下载失败（${response.status}）`)
      const blob = await response.blob()
      const href = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = href
      link.download = `聆界-${id}.wav`
      link.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (downloadError) { setError(downloadError.message || '下载失败，请重试。') }
  }

  return (
    <div className="studio-workbench" ref={workbenchRef}>
      <aside className="studio-voices-panel" aria-label="音色">
        <div className="studio-section-heading">
          <Icon name="mic" size={20} />
          <div className="studio-section-tools">
            <Button variant="icon" className="studio-icon-button" onClick={onOpenClone} aria-label="新建音色" title="新建音色">
              <Icon name="plus" size={18} />
            </Button>
            <DropdownMenuRoot>
              <DropdownMenuTrigger className="studio-icon-button" aria-label="打开声音库">
                <Icon name="caretDown" size={18} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onOpenGallery}><Icon name="books" size={16} /> 声音库</DropdownMenuItem>
                <DropdownMenuItem onSelect={onOpenClone}><Icon name="plus" size={16} /> 新建音色</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuRoot>
          </div>
        </div>
        <Label className="studio-search" htmlFor="studio-voice-search">
          <Icon name="search" size={16} />
          <input id="studio-voice-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索音色…" aria-label="搜索可用音色" />
        </Label>
        <Divider className="studio-voice-divider" />
        <ScrollAreaRoot className="studio-voice-list">
          <div className="studio-voice-list-inner">
            {visibleProfiles.map(profile => {
              const active = effectiveProfile?.id === profile.id
              return (
                <SpotlightCard
                  as="button"
                  type="button"
                  key={profile.id}
                  aria-pressed={active}
                  className={`studio-voice-option ui-structural-button${active ? ' active' : ''}`}
                  onClick={() => setSelectedProfile(profile)}
                >
                  <VoiceAvatar name={friendlyVoiceName(profile)} className="voice-avatar studio-voice-avatar" />
                  <span className="studio-voice-copy">
                    <strong>
                      {active
                        ? <ShinyText text={friendlyVoiceName(profile)} speed={5} />
                        : friendlyVoiceName(profile)}
                    </strong>
                  </span>
                  {active && <Icon name="check" className="studio-voice-selected" size={18} />}
                </SpotlightCard>
              )
            })}
            {!visibleProfiles.length && (
              <div className="studio-empty-voices">
                {loadingProfiles ? '正在加载音色…' : error || (query.trim() ? '没有匹配的音色，请换个关键词。' : '暂无可用于文稿合成的音色。')}
                <br />
                <Button size="sm" onClick={onOpenGallery}>打开声音库</Button>
                {' · '}
                <Button size="sm" onClick={onOpenClone}>创建我的声音</Button>
              </div>
            )}
          </div>
        </ScrollAreaRoot>
      </aside>

      <main className="studio-editor-panel">
        <div className="studio-editor-heading">
          <Icon name="file" size={20} />
          <div className="studio-editor-actions">
            {open && overlayHistory ? (
              <Button
                variant="icon"
                className="studio-history-trigger studio-icon-button"
                aria-expanded={historyOpen}
                aria-haspopup="dialog"
                aria-label="生成记录"
                title="生成记录"
                onClick={() => setHistoryOpen(true)}
              >
                <Icon name="history" size={18} />
                {history.length ? <small className="studio-history-count">{history.length}</small> : null}
              </Button>
            ) : null}
            <Button variant="icon" className="studio-quiet-button studio-icon-button" onClick={() => importRef.current?.click()} aria-label="导入文稿" title="导入文稿">
              <Icon name="upload" size={18} />
            </Button>
          </div>
        </div>
        <input ref={importRef} type="file" accept=".txt,.md,text/plain,text/markdown" hidden onChange={async event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          if (file.size > 1024 * 1024) { setError('文稿请控制在 1 MB 以内。'); return }
          try { setText(await file.text()); setError('') } catch { setError('读取文稿失败，请重新选择。') }
        }} />
        <textarea
          className="studio-script-editor"
          value={text}
          onChange={event => setText(event.target.value)}
          placeholder="在这里输入或粘贴要生成的文稿…"
          aria-label="文稿"
        />
        <div className="studio-synthesis-controls">
          {error ? <p className="settings-error" role="alert">{error}</p> : <span className="studio-synthesis-spacer" />}
          <div className="studio-advanced-row">
            <div className="studio-tts-style">
              <Select
                aria-label="语速"
                value={ttsSpeed}
                onValueChange={setTtsSpeed}
                options={ttsStyleSelectOptions(TTS_SPEED_OPTIONS)}
              />
              <Select
                aria-label="语气"
                value={ttsTone}
                onValueChange={setTtsTone}
                options={ttsStyleSelectOptions(TTS_TONE_OPTIONS)}
              />
            </div>
            <PopoverRoot>
              <PopoverTrigger className="studio-advanced-toggle studio-icon-button" aria-label="更多合成选项" title="更多合成选项">
                <Icon name="faders" size={18} />
              </PopoverTrigger>
              <PopoverContent align="end" side="top" collisionPadding={12} className="studio-tts-extra-popover">
                <label className="studio-tts-extra">
                  <span>补充描述</span>
                  <input
                    type="text"
                    value={ttsExtra}
                    maxLength={80}
                    onChange={event => setTtsExtra(event.target.value)}
                    placeholder="例如：更沙哑一点"
                    aria-label="补充描述"
                  />
                </label>
              </PopoverContent>
            </PopoverRoot>
            <small className="studio-service-caption">{effectiveProfile ? voiceServiceLabel(effectiveProfile.provider) : '未选择服务'}</small>
            <Button
              variant="primary"
              className="studio-generate-button"
              disabled={busy || !text.trim() || !effectiveProfile}
              aria-busy={busy || undefined}
              onClick={() => generateAudio()}
            >
              <Icon name="play" size={18} /> {busy ? '生成中…' : '生成音频'}
            </Button>
          </div>
        </div>
      </main>

      <HistoryRecords
        overlay={overlayHistory}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        history={history}
        historyFilter={historyFilter}
        onFilterChange={setHistoryFilter}
        onDownload={downloadGeneratedAudio}
        onToggleSaved={id => setHistory(current => current.map(entry => entry.id === id ? { ...entry, saved: !entry.saved } : entry))}
        onView={item => {
          applySpeakRecord(item)
          if (overlayHistory) setHistoryOpen(false)
        }}
        onRetry={item => {
          const next = applySpeakRecord(item)
          if (overlayHistory) setHistoryOpen(false)
          void generateAudio(next)
        }}
        onDelete={id => setHistory(current => dropHistoryRecord(current, id))}
        busy={busy}
        studioOpen={open}
      />
    </div>
  )
}
