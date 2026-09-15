import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  History,
  LibraryBig,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react'
import WaveformPlayer from '../audio-ui/WaveformPlayer.jsx'
import { synthesizeNativeSpeech } from '../desktop-bridge.js'
import { apiUrl } from '../app-paths.js'
import { blobToDataUrl } from '../voice-recorder.js'
import {
  friendlyVoiceName,
  recommendedVoiceProfiles,
  voiceServiceLabel,
} from '../voice-gallery.js'
import VoiceAvatar from '../VoiceAvatar.jsx'
import {
  Button,
  CollapsibleContent,
  CollapsibleRoot,
  CollapsibleTrigger,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  Divider,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
  HistoryList,
  Label,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  ScrollAreaRoot,
  ShinyText,
  SpotlightCard,
  ToggleGroupItem,
  ToggleGroupRoot,
  useMediaQuery,
} from '../ui/index.js'

function audioDataUrl(base64) {
  return `data:audio/wav;base64,${base64}`
}

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return payload
}

function HistoryRecords({
  overlay,
  open,
  onOpenChange,
  history,
  historyFilter,
  onFilterChange,
  onDownload,
  onToggleSaved,
  studioOpen,
}) {
  const visible = history.filter(item => historyFilter !== 'saved' || item.saved)
  const heading = (
    <>
      <span><History size={16} /> 生成记录{history.length ? ` · ${history.length}` : ''}</span>
      <span className="studio-history-toggle">{open ? '收起' : '展开'}</span>
    </>
  )
  const renderBody = () => (
    <>
      <ToggleGroupRoot
        className="studio-history-tabs"
        type="multiple"
        value={[historyFilter]}
        onValueChange={values => {
          const next = values.find(value => value !== historyFilter) || historyFilter
          onFilterChange(next)
        }}
      >
        <ToggleGroupItem value="all">全部</ToggleGroupItem>
        <ToggleGroupItem value="saved">已收藏</ToggleGroupItem>
      </ToggleGroupRoot>
      {!visible.length ? (
        <div className="studio-history-empty">
          {historyFilter === 'saved'
            ? '还没有收藏，生成后可点击「收藏」保留标记。'
            : '生成的音频会显示在这里，可试听、下载和收藏。本次打开期间保留。'}
        </div>
      ) : (
        <HistoryList items={visible}>
          {item => (
            <>
              <div><strong>{item.voice}</strong><small>{item.createdAt}</small></div>
              <p>{item.text}</p>
              <WaveformPlayer src={item.url} open={studioOpen} label="生成结果" />
              <div className="studio-result-actions">
                <button type="button" onClick={() => onDownload(item.url, item.id)}>下载音频</button>
                <button
                  type="button"
                  aria-pressed={Boolean(item.saved)}
                  onClick={() => onToggleSaved(item.id)}
                >
                  {item.saved ? '取消收藏' : '收藏'}
                </button>
              </div>
            </>
          )}
        </HistoryList>
      )}
    </>
  )

  if (overlay) {
    return (
      <>
        <aside className="studio-history-panel" data-state={open ? 'open' : 'closed'}>
          <button type="button" className="studio-history-heading" onClick={() => onOpenChange(true)}>
            {heading}
          </button>
          {open ? null : <div hidden>{renderBody()}</div>}
        </aside>
        <DialogRoot modal={false} open={open} onOpenChange={onOpenChange}>
          <DialogPortal>
            <DialogContent
              className="studio-history-dialog"
              onOpenAutoFocus={event => event.preventDefault()}
              onCloseAutoFocus={event => event.preventDefault()}
              onInteractOutside={event => event.preventDefault()}
            >
              <div className="studio-history-dialog-heading">
                <div>
                  <DialogTitle>生成记录{history.length ? ` · ${history.length}` : ''}</DialogTitle>
                  <DialogDescription>本次打开期间保留，可试听、下载和收藏。</DialogDescription>
                </div>
                <DialogClose className="ui-button--icon" aria-label="关闭生成记录">
                  <X size={16} />
                </DialogClose>
              </div>
              {renderBody()}
            </DialogContent>
          </DialogPortal>
        </DialogRoot>
      </>
    )
  }

  return (
    <CollapsibleRoot
      className="studio-history-panel"
      open={open}
      onOpenChange={onOpenChange}
      data-state={open ? 'open' : 'closed'}
    >
      <CollapsibleTrigger className="studio-history-heading">
        {heading}
      </CollapsibleTrigger>
      <CollapsibleContent forceMount hidden={!open} aria-hidden={!open}>
        {renderBody()}
      </CollapsibleContent>
    </CollapsibleRoot>
  )
}

export default function StudioWorkbench({ open, nativeEnvironment, runtime, nativeGatewayReady, preferredProfile, onOpenGallery, onOpenClone, demoDraft }) {
  const [profiles, setProfiles] = useState([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [selectedProfile, setSelectedProfile] = useState(null)
  useEffect(() => {
    if (preferredProfile && ['ready', 'confirmed'].includes(preferredProfile.status) && preferredProfile.provider === 'dashscope') setSelectedProfile(preferredProfile)
  }, [preferredProfile])
  const [query, setQuery] = useState('')
  const [text, setText] = useState('')
  const appliedDemo = useRef(null)
  useEffect(() => {
    if (!demoDraft?.id || appliedDemo.current === demoDraft.id) return
    appliedDemo.current = demoDraft.id
    setText(current => current ? `${current}\n\n${demoDraft.text}` : demoDraft.text)
  }, [demoDraft])
  const [history, setHistory] = useState([])
  const [historyFilter, setHistoryFilter] = useState('all')
  const [historyOpen, setHistoryOpen] = useState(false)
  const overlayHistory = useMediaQuery('(min-width: 601px) and (max-width: 1100px)')
  useEffect(() => {
    if (!open) setHistoryOpen(false)
  }, [open])
  const workbenchRef = useRef(null)
  useEffect(() => {
    if (!open || !workbenchRef.current) return undefined
    const element = workbenchRef.current
    const measure = () => {
      const rail = document.querySelector('.app-rail')?.getBoundingClientRect()
      const bottom = rail && rail.top > innerHeight / 2 ? Math.min(innerHeight, rail.top) : innerHeight
      element.style.setProperty('--studio-viewport-room', `${Math.max(240, bottom - element.getBoundingClientRect().top - 16)}px`)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element.parentElement)
    window.addEventListener('resize', measure)
    measure()
    return () => { observer.disconnect(); window.removeEventListener('resize', measure) }
  }, [open])
  const importRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setLoadingProfiles(true)
    const loadProfiles = async () => {
      if (nativeEnvironment?.localSpeech && !nativeEnvironment.services?.DASHSCOPE_API_KEY) { setLoadingProfiles(false); return }
      let lastError
      for (let attempt = 0; attempt < 30 && !cancelled; attempt += 1) {
        if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 400))
        try {
          const response = await fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
          if (!response.ok) throw new Error(`声音库请求失败（${response.status}）`)
          const payload = await response.json()
          if (cancelled) return
          const nextProfiles = recommendedVoiceProfiles(payload.profiles || [])
            .filter(profile => ['ready', 'confirmed'].includes(profile.status) && profile.provider === 'dashscope')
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

  const generateAudio = async () => {
    const draft = text.trim()
    if (!draft || !effectiveProfile || busy) return
    setBusy(true)
    setError('')
    try {
      if (effectiveProfile.provider === 'macos-say') {
        const blob = await synthesizeNativeSpeech(draft)
        const url = await blobToDataUrl(blob)
        setHistoryOpen(window.innerWidth > 1100)
        setHistory(current => [{ id: crypto.randomUUID(), text: draft, voice: selectedName, url, createdAt: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) }, ...current])
        return
      }
      const response = await fetch(apiUrl('voice/narrate'), {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: draft,
          profile_id: selectedProfile.id,
          voice: selectedProfile.remote_voice_id,
        }),
      })
      const payload = await readJson(response)
      const url = audioDataUrl(payload.audio_base64)
      setHistoryOpen(window.innerWidth > 1100)
      setHistory(current => [{
        id: `${Date.now()}-${Math.random()}`,
        text: draft,
        voice: selectedName,
        url,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }, ...current])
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
      <aside className="studio-voices-panel">
        <div className="studio-section-heading">
          <div>
            <span className="studio-eyebrow"><span className="studio-step">1</span> 选择音色</span>
            <strong>
              <ShinyText text={selectedName} disabled={!effectiveProfile} speed={5} />
            </strong>
          </div>
          <DropdownMenuRoot>
            <DropdownMenuTrigger className="studio-icon-button" aria-label="打开声音库">
              <ChevronDown size={16} aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onOpenGallery}><LibraryBig size={14} /> 声音库</DropdownMenuItem>
              <DropdownMenuItem onSelect={onOpenClone}><Plus size={14} /> 新建音色</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuRoot>
        </div>
        <p className="studio-voice-hint">为这次合成选择一个声音。</p>

        <div className="studio-subheading"><span>可用音色</span><Button size="sm" onClick={onOpenClone}><Plus size={14} /> 新建</Button></div>
        <Label className="studio-search" htmlFor="studio-voice-search">
          <Search size={14} aria-hidden="true" />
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
                  <span className="studio-voice-copy"><strong>{friendlyVoiceName(profile)}</strong><small>{profile.provider === 'macos-say' ? '本机朗读 · 免费使用' : '我的音色 · 在线合成'}</small></span>
                  {active && <Check className="studio-voice-selected" size={16} aria-label="已选中" />}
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
        <div className="studio-editor-heading"><span><span className="studio-step">2</span> 输入文稿</span><Button variant="quiet" className="studio-quiet-button" onClick={() => importRef.current?.click()}><Plus size={14} /> 导入文稿</Button></div>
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
          <div className="studio-control-heading"><span><Volume2 size={16} /> 合成设置</span><span className="studio-selection-label">{selectedName}</span></div>
          <div className="studio-advanced-row">
            <span>语言随文稿自动识别</span>
            <PopoverRoot>
              <PopoverTrigger className="studio-advanced-toggle">
                <SlidersHorizontal size={14} /> 音色信息 <ChevronDown size={14} />
              </PopoverTrigger>
              <PopoverContent align="end" side="top" className="studio-voice-info">
                {effectiveProfile ? `语音服务：${voiceServiceLabel(effectiveProfile.provider)} · 音色：${selectedName}` : '请先在左侧选择一个音色。'}
              </PopoverContent>
            </PopoverRoot>
          </div>
          {(!text.trim() || !effectiveProfile) && <p className="studio-form-hint">{!effectiveProfile ? '先选择音色，再输入文稿即可生成。' : '请输入或导入需要朗读的文稿。'}</p>}
          {error && <p className="settings-error">{error}</p>}
          <Button
            variant="primary"
            className="studio-generate-button"
            disabled={busy || !text.trim() || !effectiveProfile}
            aria-busy={busy || undefined}
            onClick={generateAudio}
          >
            <Play size={17} fill="currentColor" /> {busy ? '生成中…' : '生成音频'}
          </Button>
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
        studioOpen={open}
      />
    </div>
  )
}
