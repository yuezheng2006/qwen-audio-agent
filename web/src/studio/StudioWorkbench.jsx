import { resolveHistoryVoice } from './history-voice.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  Icon,
  Label,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
  ScrollAreaRoot,
  Select,
  SpotlightCard,
} from '../ui/index.js'
import HistoryRecords from './HistoryRecords.jsx'
import {
  blobFromBase64,
  createHistoryRecord,
  dropHistoryRecord,
  shouldRevealStudioHistory,
  speakSourceFromHistory,
} from './synthesis-history.js'
import { scriptEditorOverflow } from './script-overflow.js'
import { SCRIPT_SHORTCUTS } from './script-shortcuts.js'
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

export default function StudioWorkbench({ open, nativeEnvironment, runtime, nativeGatewayReady, preferredProfile, onOpenGallery, onOpenClone, onOpenModels, demoDraft }) {
  const [profiles, setProfiles] = useState([])
  const [loadingProfiles, setLoadingProfiles] = useState(true)
  const [selectedProfile, setSelectedProfile] = useState(null)
  const [selectedTtsProvider, setTtsProvider] = useState('')
  const ttsProvider = selectedTtsProvider || (nativeEnvironment?.localSpeech
    && !nativeEnvironment.services?.DASHSCOPE_API_KEY
    && !nativeEnvironment.services?.GOOGLE_API_KEY ? 'macos-say' : 'dashscope')
  useEffect(() => {
    if (preferredProfile && isStudioReadyProfile(preferredProfile)) {
      setSelectedProfile(preferredProfile)
      setTtsProvider(preferredProfile.provider)
    }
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
  const { history, setHistory } = useSynthesisHistory()
  const [historyFilter, setHistoryFilter] = useState('all')
  const [historyOpen, setHistoryOpen] = useState(false)
  const overlayHistory = true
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
  const scriptRef = useRef(null)
  useLayoutEffect(() => {
    const element = scriptRef.current
    if (!element) return undefined
    const fit = () => {
      element.style.overflowY = 'hidden'
      element.style.overflowY = scriptEditorOverflow(element.scrollHeight, element.clientHeight)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [text, open])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    setLoadingProfiles(true)
    const loadProfiles = async () => {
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
          setSelectedProfile(current => {
            const next = nextProfiles.find(profile => profile.id === current?.id) || active || null
            if (next?.provider) setTtsProvider(next.provider)
            return next
          })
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
  const providerProfiles = availableProfiles.filter(profile => profile.provider === ttsProvider)
  const effectiveProfile = selectedProfile?.provider === ttsProvider
    ? selectedProfile
    : providerProfiles[0] || null
  const visibleProfiles = providerProfiles.filter(profile => {
    const value = [friendlyVoiceName(profile), profile.provider, profile.label]
      .join(' ')
      .toLowerCase()
    return value.includes(query.trim().toLowerCase())
  })


  const applySpeakRecord = item => {
    const source = speakSourceFromHistory(item)
    const profile = resolveHistoryVoice(availableProfiles, source)
    setText(source.text)
    if (profile) {
      setSelectedProfile(profile)
      setTtsProvider(profile.provider)
      setError('')
    } else {
      setError('原音色已不可用，文稿已恢复。请重新选择音色后生成。')
    }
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
    <div className="studio-workbench studio-workbench--composer studio-workbench--focused" data-history-visible={!overlayHistory && historyOpen} ref={workbenchRef}>
      <main className="studio-editor-panel">
        <div className="studio-editor-heading">
          <div className="studio-editor-context"><h3 className="studio-panel-title">配音文稿</h3></div>
          <div className="studio-editor-actions">
            {open ? (
              <Button
                className="studio-history-trigger studio-text-action"
                aria-expanded={historyOpen}
                aria-haspopup="dialog"
                aria-label="生成记录"
                title="生成记录"
                onClick={() => setHistoryOpen(current => !current)}
              >
                <Icon name="history" size={16} />记录{history.length ? ` · ${history.length}` : ''}
              </Button>
            ) : null}
            <Button className="studio-text-action" onClick={() => importRef.current?.click()} aria-label="导入文稿" title="导入文稿">
              <Icon name="upload" size={16} />导入
            </Button>
          </div>
        </div>
        <div className="studio-script-shortcuts" role="group" aria-label="示例文稿">
          {SCRIPT_SHORTCUTS.map(item => (
            <button
              key={item.id}
              type="button"
              className="studio-script-shortcut"
              aria-pressed={text === item.text}
              onClick={() => { setText(item.text); setError('') }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input ref={importRef} type="file" accept=".txt,.md,text/plain,text/markdown" hidden onChange={async event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          if (file.size > 1024 * 1024) { setError('文稿请控制在 1 MB 以内。'); return }
          try { setText(await file.text()); setError('') } catch { setError('读取文稿失败，请重新选择。') }
        }} />
        <textarea
          ref={scriptRef}
          className="studio-script-editor"
          value={text}
          onChange={event => setText(event.target.value)}
          placeholder="输入或粘贴文稿…"
          aria-label="文稿"
        />
        <div className="studio-script-meta"><span>{text.trim() ? '文稿已就绪' : '支持中文与英文文稿'}</span><span>{Array.from(text).length.toLocaleString()} 字</span></div>
      </main>

      <aside className="studio-control-rail" aria-label="配音设置">
        <div className="studio-synthesis-controls">
            <Button
              variant="primary"
              className="studio-generate-button"
              disabled={busy || !text.trim() || !effectiveProfile}
              aria-busy={busy || undefined}
              onClick={() => generateAudio()}
            >
              <Icon name="play" size={16} /> {busy ? '生成中…' : '生成音频'}
            </Button>
          {error ? <p className="settings-error" role="alert">{error}</p> : <span className="studio-synthesis-spacer" />}
          <div className="studio-current-voice">
            {effectiveProfile && <VoiceAvatar name={friendlyVoiceName(effectiveProfile)} className="voice-avatar" />}
            <span><small>当前音色</small><strong>{effectiveProfile ? friendlyVoiceName(effectiveProfile) : '请先选择音色'}</strong></span>
            <small>{effectiveProfile ? voiceServiceLabel(effectiveProfile.provider) : ''}</small>
          </div>
          <div className="studio-advanced-row">
            <div className="studio-tts-style">
              <div className="studio-labeled-control"><span>语速</span><Select
                aria-label="语速"
                value={ttsSpeed}
                onValueChange={setTtsSpeed}
                options={ttsStyleSelectOptions(TTS_SPEED_OPTIONS)}
              /></div>
              <div className="studio-labeled-control"><span>语气</span><Select
                aria-label="语气"
                value={ttsTone}
                onValueChange={setTtsTone}
                options={ttsStyleSelectOptions(TTS_TONE_OPTIONS)}
              /></div>
            </div>
            <PopoverRoot>
              <PopoverTrigger className="studio-advanced-toggle studio-text-action" aria-label="更多合成选项" title="更多合成选项">
                <Icon name="faders" size={16} /><span>更多设置</span>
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

          </div>
        </div>
        <details className="studio-voice-picker"><summary><Icon name="books" size={16} />更换音色</summary>
      <aside className="studio-voices-panel" aria-label="音色">
        <h3 className="studio-panel-title">选择音色</h3>
        <div className="studio-search">
          <Label htmlFor="studio-voice-search">
            <Icon name="search" size={16} />
          </Label>
          <input id="studio-voice-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索音色…" aria-label="搜索可用音色" />
        </div>
        <div className="studio-provider-switch" role="group" aria-label="TTS 服务">
          <Select
            aria-label="TTS 服务"
            value={ttsProvider}
            onValueChange={provider => {
              if (!provider) return
              setTtsProvider(provider)
              setSelectedProfile(current => current?.provider === provider ? current : null)
            }}
            options={[
              { value: 'dashscope', label: '通义语音' },
              ...(nativeEnvironment?.localSpeech ? [{ value: 'macos-say', label: '系统语音 · 本机' }] : []),
              { value: 'gemini', label: 'Gemini Audio' },
              { value: 'listenhub', label: voiceServiceLabel('listenhub') },
              { value: 'local-audiocpp', label: voiceServiceLabel('local-audiocpp') },
            ]}
          />
        </div>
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
                    <strong>{friendlyVoiceName(profile)}</strong>
                    <small>{voiceServiceLabel(profile.provider)}</small>
                  </span>
                  <span className="studio-voice-selection" aria-hidden="true">{active ? '✓ 当前' : ''}</span>
                </SpotlightCard>
              )
            })}
            {!visibleProfiles.length && (
              <div className="studio-empty-voices">
                {loadingProfiles ? '正在加载音色…' : error || (query.trim() ? '没有匹配的音色，请换个关键词。' : '暂无可用于文稿合成的音色。')}
                <br />
                {!loadingProfiles && !profiles.length && onOpenModels && <><p>第一次使用？先安装本地模型并试听，再把音色加入声音库。</p><Button size="sm" onClick={onOpenModels}>准备本地声音</Button><br /></>}
                <Button size="sm" onClick={onOpenGallery}>打开声音库</Button>
                {' · '}
                <Button size="sm" onClick={onOpenClone}>创建我的声音</Button>
              </div>
            )}
          </div>
        </ScrollAreaRoot>
        <div className="studio-library-actions">
          <Button onClick={onOpenClone}><Icon name="plus" size={16} />创建我的声音</Button>
          <Button onClick={onOpenGallery}><Icon name="books" size={16} />声音库</Button>
        </div>
      </aside>

        </details>
      </aside>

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
          if (next.profile) void generateAudio(next)
        }}
        onDelete={id => setHistory(current => dropHistoryRecord(current, id))}
        busy={busy}
        studioOpen={open}
      />
    </div>
  )
}
