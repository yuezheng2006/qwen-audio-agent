import { useCallback, useEffect, useRef, useState } from 'react'
import PodcastPanel from './studio/PodcastPanel.jsx'
import VoiceGallery from './VoiceGallery.jsx'
import VoiceAvatar from './VoiceAvatar.jsx'
import './clone-story.css'
import { cloneModelLabel, cloneModelOptions, cloneProviderInfo, cloneProviderOptions, dataBoundaryCopy, resolveCloneModel } from './clone-provider-labels.js'
import AudioOrb from './audio-ui/AudioOrb.jsx'
import VoiceGlow from './audio-ui/VoiceGlow.jsx'
import { cloneCallHint, cloneOrbState, CLONE_GUIDE_TIPS, CLONE_PAGE_SUMMARY, formatCloneTimer } from './clone-call.js'
import { Button, CollapsibleContent, CollapsibleRoot, CollapsibleTrigger, Icon, Select, ToggleGroupItem, ToggleGroupRoot } from './ui/index.js'
import VoiceDesignPanel from './VoiceDesignPanel.jsx'
import MediaPanel from './studio/MediaPanel.jsx'
import LiveTranslatePanel from './LiveTranslatePanel.jsx'
import SingingPanel from './SingingPanel.jsx'
import StudioOverview from './StudioOverview.jsx'
import NativeSamplePreview from './NativeSamplePreview.jsx'
import { isNativeClient, synthesizeNativeSpeech } from './desktop-bridge.js'
import { acquireMicrophoneStream } from './audio-devices.js'
import ModelCataloguePanel from './ModelCataloguePanel.jsx'
import {
  friendlyVoiceName,
} from './voice-gallery.js'
import {
  defaultVoiceStudioView,
  mediaFormFromView,
  podcastFormFromView,
  readStoredMediaForm,
  readStoredPodcastForm,
  readStoredStudioView,
  resolveMediaForm,
  resolvePodcastForm,
  resolveVoiceStudioView,
  writeStoredMediaForm,
  writeStoredPodcastForm,
  writeStoredStudioView,
} from './voice-studio-launchpad.js'

const STUDIO_TABS = [
  ['overview', '首页', 'home'],
  ['podcast', '播客', 'waveform'],
  ['gallery', '声音库', 'books'],
  ['design', '声音设计', 'wand'],
  ['clone', '声音克隆', 'fingerprint'],
  ['transcribe', '转录', 'file'],
  ['translate', '实时翻译', 'translate'],
  ['singing', '歌曲创作', 'music'],
  ['catalogue', '模型与配置', 'faders'],
]
import {
  blobToDataUrl,
  clampClipRange,
  decodeAudioClip,
  selectRecorderMimeType,
} from './voice-recorder.js'
import { apiUrl } from './app-paths.js'

const CLONE_PROVIDER_FALLBACKS = ['dashscope', 'fish', 'listenhub', 'minimax']

async function readJson(response) {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error || `请求失败（${response.status}）`)
  }
  return payload
}

function waitForHealth(match, { timeoutMs = 25000 } = {}) {
  const deadline = Date.now() + timeoutMs
  return (async () => {
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 500))
      try {
        const health = await readJson(await fetch(apiUrl('health')))
        if (match(health)) return health
      } catch {
        // gateway restarting
      }
    }
    throw new Error('Gateway 重启超时，请稍后刷新页面')
  })()
}

function qualityTipsFrom(voiceCapabilities) {
  const dash = voiceCapabilities?.providers?.find(item => item.id === 'dashscope')
  const tips = dash?.quality_tips || voiceCapabilities?.providers?.[0]?.quality_tips
  return Array.isArray(tips) ? tips : []
}

function providerCapabilities(voiceCapabilities, provider) {
  return voiceCapabilities?.providers?.find(item => item.id === provider) || null
}

function cloneTtsDraft(runtime) {
  const provider = runtime?.cascade?.ttsProvider || 'dashscope'
  return {
    provider,
    model: resolveCloneModel(provider, runtime?.cascade?.tts),
    voice: runtime?.cascade?.voice || runtime?.realtimeVoice || '',
  }
}

function RecordingClipEditor({ open, disabled = false, onSampleReady }) {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [duration, setDuration] = useState(0)
  const [clip, setClip] = useState({ start: 0, end: 0 })
  const [rawUrl, setRawUrl] = useState('')
  const [clipUrl, setClipUrl] = useState('')
  const [rawBlob, setRawBlob] = useState(null)
  const [sampleBlob, setSampleBlob] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sourceMode, setSourceMode] = useState('record')
  const openRef = useRef(open)
  openRef.current = open
  const mountedRef = useRef(true)
  const sampleRevision = useRef(0)
  const metadataRef = useRef(null)
  const previewAudioRef = useRef(null)
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const startedAtRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
    mountedRef.current = false
    sampleRevision.current += 1
    if (metadataRef.current) { metadataRef.current.onloadedmetadata = null; metadataRef.current.onerror = null }
    clearInterval(timerRef.current)
    streamRef.current?.getTracks().forEach(track => track.stop())
    const recorder = recorderRef.current
    if (recorder) {
      recorder.onstop = null
      recorder.ondataavailable = null
      if (recorder.state !== 'inactive') recorder.stop()
    }
    }
  }, [])

  useEffect(() => () => {
    if (rawUrl) URL.revokeObjectURL(rawUrl)
  }, [rawUrl])

  useEffect(() => () => {
    if (clipUrl) URL.revokeObjectURL(clipUrl)
  }, [clipUrl])

  useEffect(() => {
    if (!open) previewAudioRef.current?.pause()
    if (!open && recorderRef.current?.state === 'recording') {
      clearInterval(timerRef.current)
      recorderRef.current.stop()
    }
  }, [open])

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }

  const acceptAudioBlob = (blob, fallbackDuration = 0) => {
    if (!blob || !mountedRef.current) return
    const revision = ++sampleRevision.current
    if (metadataRef.current) { metadataRef.current.onloadedmetadata = null; metadataRef.current.onerror = null }
    previewAudioRef.current?.pause()
    setDuration(0)
    setClip({ start: 0, end: 0 })
    onSampleReady?.(null)
    const url = URL.createObjectURL(blob)
    setRawUrl(current => {
      if (current) URL.revokeObjectURL(current)
      return url
    })
    if (isNativeClient()) {
      const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext
      if (Context) {
        const context = new Context(1, 1, 44100)
        void blob.arrayBuffer().then(data => context.decodeAudioData(data)).then(decoded => {
          if (!mountedRef.current || sampleRevision.current !== revision) return
          setDuration(decoded.duration)
          setClip({ start: 0, end: decoded.duration })
        }).catch(() => { if (mountedRef.current && sampleRevision.current === revision) setError('无法读取音频，请重新选择可播放的音频文件。') })
      }
      setRawBlob(blob); setSampleBlob(blob); setClipUrl('')
      return
    }
    const audio = new Audio(url)
    metadataRef.current = audio
    audio.preload = 'metadata'
    const setAudioDuration = () => {
      if (!mountedRef.current || sampleRevision.current !== revision) return
      const nextDuration = Number.isFinite(audio.duration) ? audio.duration : fallbackDuration
      setDuration(nextDuration)
      setClip({ start: 0, end: nextDuration })
    }
    audio.onloadedmetadata = setAudioDuration
    audio.onerror = () => { if (!mountedRef.current || sampleRevision.current !== revision) return; setAudioDuration(); setError('无法读取音频，请重新选择可播放的音频文件。') }
    setRawBlob(blob)
    setSampleBlob(blob)
    setClipUrl('')
  }

  const startRecording = async () => {
    if (busy || disabled || !openRef.current) return
    setSourceMode('record')
    setError('')
    if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      setError('当前浏览器不支持录音，请使用最新版 Chrome、Safari 或 Edge。')
      return
    }
    setBusy(true)
    onSampleReady?.(null)
    try {
      const stream = await acquireMicrophoneStream(navigator.mediaDevices)
      if (!mountedRef.current || !openRef.current) { stream.getTracks().forEach(track => track.stop()); return }
      streamRef.current = stream
      const mimeType = selectRecorderMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      streamRef.current = stream
      recorderRef.current = recorder
      recorder.ondataavailable = event => {
        if (event.data.size) chunksRef.current.push(event.data)
      }
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        clearInterval(timerRef.current)
        acceptAudioBlob(blob, (Date.now() - startedAtRef.current) / 1000)
        setRecording(false)
        stopTracks()
      }
      startedAtRef.current = Date.now()
      recorder.start(250)
      setElapsed(0)
      setRecording(true)
      clearInterval(timerRef.current)
      timerRef.current = setInterval(() => setElapsed(value => value + 1), 1000)
    } catch (err) {
      stopTracks()
      setError(err?.name === 'NotAllowedError'
        ? '录音权限被拒绝，请在浏览器设置中允许麦克风。'
        : '无法开始录音，请检查麦克风设备。')
    } finally {
      setBusy(false)
    }
  }

  const ingestAudioFile = event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy || disabled) return
    if (!file.size || file.size > 50 * 1024 * 1024) { setError('请选择非空且不超过 50 MB 的音频文件。'); return }
    if (!file.type.startsWith('audio/') && !/\.(wav|mp3|m4a|flac|ogg|aac|webm)$/i.test(file.name)) {
      setError('请选择 WAV、MP3、M4A、FLAC、OGG 或 WebM 音频。')
      return
    }
    setError('')
    acceptAudioBlob(file)
  }

  const stopRecording = () => {
    clearInterval(timerRef.current)
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const setClipValue = (key, value) => {
    const next = clampClipRange(
      key === 'start' ? value : clip.start,
      key === 'end' ? value : clip.end,
      duration,
    )
    setClip(next)
    setClipUrl('')
    onSampleReady?.(null)
  }

  const previewClip = async () => {
    if (!rawBlob || !duration || busy || disabled) return
    const revision = sampleRevision.current
    setBusy(true)
    setError('')
    try {
      const wav = await decodeAudioClip(rawBlob, clip.start, clip.end)
      if (!mountedRef.current || revision !== sampleRevision.current) return
      if (wav.size > 5 * 1024 * 1024) throw new Error('裁剪后的样本超过 5 MB，请缩短片段后重试。')
      const url = URL.createObjectURL(wav)
      setClipUrl(current => {
        if (current) URL.revokeObjectURL(current)
        return url
      })
      setSampleBlob(wav)
      onSampleReady?.(wav, clip)
      return wav
    } catch (reason) {
      setError(reason.message?.includes('5 MB') ? reason.message : '录音格式无法解析，请重新录制。')
    } finally {
      setBusy(false)
    }
  }

  const downloadClip = async () => {
    const wav = await previewClip()
    if (!wav) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(wav)
    link.download = 'lingora-voice-sample.wav'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  const resetSample = () => {
    if (recording) {
      stopRecording()
      return
    }
    sampleRevision.current += 1
    previewAudioRef.current?.pause()
    setRawBlob(null)
    setRawUrl('')
    setClipUrl('')
    setSampleBlob(null)
    setDuration(0)
    setClip({ start: 0, end: 0 })
    onSampleReady?.(null)
  }

  const hasSample = Boolean(rawBlob)
  const hint = cloneCallHint({ recording, busy, sourceMode, hasSample })
  const showUpload = sourceMode === 'upload' && !rawBlob && !recording
  const nativePreview = isNativeClient() && hasSample && !recording
  const showGuide = sourceMode === 'record' && !recording && !hasSample

  return (
    <section className="voice-recorder clone-capture" aria-label="录制声音样本">
      {recording && (
        <VoiceGlow
          level={0.46}
          processing={busy}
          active
        />
      )}
      <div className="clone-capture-tabs" role="tablist" aria-label="声音样本来源">
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === 'record'}
          disabled={busy || disabled || recording}
          onClick={() => setSourceMode('record')}
        >
          <Icon name="mic" size={16} />
          录音
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === 'upload'}
          aria-label="上传音频"
          disabled={busy || disabled || recording}
          onClick={() => { stopRecording(); setSourceMode('upload') }}
        >
          <Icon name="upload" size={16} />
          上传
        </button>
      </div>
      <div className="clone-capture-panel">
        {showUpload ? (
          <label className="voice-upload-dropzone">
            <input type="file" disabled={busy || disabled} accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac,.webm" onChange={ingestAudioFile} />
            <Icon name="upload" size={22} />
            <strong>选择或拖入音频</strong>
            <span>WAV · MP3 · M4A，建议 5–15 秒</span>
          </label>
        ) : (
          <>
            {showGuide && (
              <ul className="clone-capture-tips">
                {CLONE_GUIDE_TIPS.map(tip => (
                  <li key={tip.title}>
                    <span className="clone-capture-tip-icon" aria-hidden="true">
                      <Icon name={tip.icon} size={20} />
                    </span>
                    <strong>{tip.title}</strong>
                    <p>{tip.body}</p>
                  </li>
                ))}
              </ul>
            )}
            {(recording || hasSample) && (
              <>
                {(recording || duration > 0) && (
                  <p className="clone-call-timer" aria-label="录音时长">{formatCloneTimer(recording ? elapsed : duration)}</p>
                )}
                <div className="clone-call-hero">
                  <AudioOrb
                    className="clone-call-orb"
                    size={160}
                    state={cloneOrbState({ recording, busy, hasSample })}
                    getVolume={() => (recording ? 0.28 : hasSample ? 0.12 : 0)}
                  />
                </div>
                <p className="clone-call-script">
                  {recording ? '用自然的声音继续说' : hasSample ? '裁剪后即可提取' : CLONE_PAGE_SUMMARY}
                </p>
              </>
            )}
            {duration > 0 && !recording && (
              <div className="voice-clip-editor">
                <div className="voice-clip-track" aria-hidden="true">
                  <span style={{ left: `${(clip.start / duration) * 100}%`, right: `${100 - (clip.end / duration) * 100}%` }} />
                </div>
                <label>
                  起点 <input disabled={busy || disabled} type="range" min="0" max={duration} step="0.01" value={clip.start} onChange={event => setClipValue('start', event.target.value)} />
                  <output>{clip.start.toFixed(1)}s</output>
                </label>
                <label>
                  终点 <input disabled={busy || disabled} type="range" min="0" max={duration} step="0.01" value={clip.end} onChange={event => setClipValue('end', event.target.value)} />
                  <output>{clip.end.toFixed(1)}s</output>
                </label>
                <div className="voice-clip-actions">
                  <Button disabled={busy || disabled || clip.end <= clip.start} onClick={previewClip}>
                    {busy ? '处理中…' : '应用裁剪'}
                  </Button>
                  <Button variant="quiet" disabled={busy || disabled || !sampleBlob || clip.end <= clip.start} onClick={downloadClip}>下载 WAV</Button>
                </div>
              </div>
            )}
            <div className="clone-capture-toolbar">
              {(recording || hasSample) && (
                <p className="clone-call-status" role="status">
                  {recording && (
                    <span className="clone-call-dots" aria-hidden="true">
                      <i /><i /><i />
                    </span>
                  )}
                  <strong>{hint}</strong>
                </p>
              )}
              <div className="clone-capture-actions">
                {(recording || hasSample) && (
                  <button
                    type="button"
                    className="clone-call-btn clone-call-hangup ui-structural-button"
                    aria-label="重选"
                    disabled={busy || disabled}
                    onClick={resetSample}
                  >
                    <Icon name="x" size={20} />
                  </button>
                )}
                {nativePreview ? (
                  <NativeSamplePreview compact blob={sampleBlob || rawBlob} open={open} />
                ) : hasSample ? (
                  <button
                    type="button"
                    className="clone-call-btn ui-structural-button"
                    aria-label="试听当前样本"
                    disabled={busy || disabled || recording}
                    onClick={() => previewAudioRef.current?.play()}
                  >
                    <Icon name="play" size={20} />
                  </button>
                ) : null}
                <Button
                  variant="primary"
                  className="clone-capture-record"
                  disabled={busy || disabled}
                  aria-pressed={recording}
                  onClick={recording ? stopRecording : startRecording}
                >
                  {recording ? '停止录音' : '开始录音'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
      {rawBlob && rawUrl && !isNativeClient() && (
        <audio ref={previewAudioRef} className="voice-recorded-audio" src={clipUrl || rawUrl} />
      )}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
  )
}

function ClonePage({
  open,
  nativeEnvironment,
  serviceReady = true,
  runtime,
  onRuntimeChange,
  onModeSwitching,
}) {
  const [ttsDraft, setTtsDraft] = useState(() => cloneTtsDraft(runtime))
  const [voiceCapabilities, setVoiceCapabilities] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pendingAction, setPendingAction] = useState('')
  const [error, setError] = useState('')
  const [sampleBlob, setSampleBlob] = useState(null)
  const [sampleReady, setSampleReady] = useState(false)
  const [success, setSuccess] = useState('')
  const [label, setLabel] = useState('我的声音')
  const [showOptions, setShowOptions] = useState(false)

  const refreshCaps = useCallback(async () => {
    const res = await fetch(apiUrl('voice/capabilities'))
    if (res.status === 503) {
      setVoiceCapabilities(null)
      return
    }
    setVoiceCapabilities(await readJson(res))
  }, [])

  useEffect(() => {
    if (!open || !serviceReady) return undefined
    setTtsDraft(cloneTtsDraft(runtime))
    setError('')
    let cancelled = false
    refreshCaps().catch(err => {
      if (!cancelled) setError(err.message)
    })
    return () => {
      cancelled = true
    }
  }, [
    open,
    serviceReady,
    runtime?.cascade?.ttsProvider,
    runtime?.cascade?.tts,
    runtime?.cascade?.voice,
    runtime?.realtimeVoice,
    refreshCaps,
  ])

  const applyTts = async () => {
    setPendingAction('apply')
    setSuccess('')
    setBusy(true)
    setError('')
    onModeSwitching?.(true)
    try {
      const caps = providerCapabilities(voiceCapabilities, ttsDraft.provider)
      if (caps?.can_import_id) {
        await readJson(await fetch(apiUrl('voice/import'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: ttsDraft.provider,
            remote_voice_id: ttsDraft.voice,
            label,
            target_model: ttsDraft.model,
          }),
        }))
      }
      await readJson(await fetch(apiUrl('runtime/cascade-tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ttsDraft),
      }))
      const next = await waitForHealth(health => (
        health.frontendMode === 'cascade'
        && (!ttsDraft.provider || health.cascade?.ttsProvider === ttsDraft.provider)
      ))
      onRuntimeChange?.(next)
      setSuccess('音色已应用，语音服务已重新连接。')
    } catch (err) {
      setError(err.message)
    } finally {
      onModeSwitching?.(false)
      setBusy(false)
      setPendingAction('')
    }
  }

  const tips = qualityTipsFrom(voiceCapabilities)
  const activeProvider = providerCapabilities(voiceCapabilities, ttsDraft.provider)
  const cloneProviders = voiceCapabilities?.providers?.length
    ? voiceCapabilities.providers
      .filter(provider => provider.can_import_id || provider.can_enroll)
      .map(provider => provider.id)
    : CLONE_PROVIDER_FALLBACKS

  const run = async operation => {
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (err) {
      setError(err?.message || '操作失败，请稍后重试。')
    } finally {
      setBusy(false)
      setPendingAction('')
    }
  }

  const cloneRecordedVoice = async () => {
    if (!sampleBlob) return
    setPendingAction('clone')
    setSuccess('')
    await run(async () => {
      const sample = await blobToDataUrl(sampleBlob)
      const result = await readJson(await fetch(apiUrl('voice/clone'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: ttsDraft.provider,
          label,
          target_model: ttsDraft.model,
          sample_data_url: sample,
        }),
      }))
      setSampleReady(false)
      if (result.profile) setSuccess(`音色已创建：${result.profile.label || label}，请到声音库确认并启用。`)
      await refreshCaps().catch(() => { setError('音色已保存，但能力状态刷新失败。请勿重复提交，可稍后重新打开此页。') })
    })
  }

  const providerInfo = cloneProviderInfo(ttsDraft.provider, nativeEnvironment?.services)
  const optionsSummary = `${providerInfo.label}${ttsDraft.model ? ` · ${cloneModelLabel(ttsDraft.provider, ttsDraft.model)}` : ''}`
  const modelOptions = cloneModelOptions(ttsDraft.provider, ttsDraft.model)

  return (
    <div className="voice-studio-body voice-clone-body">
      <CollapsibleRoot className="clone-setup" open={showOptions} onOpenChange={setShowOptions}>
        <header className="clone-heading">
          <div className="clone-heading-copy">
            <h2>声音克隆</h2>
            <p className="clone-heading-summary">{CLONE_PAGE_SUMMARY}</p>
          </div>
          {!showOptions && <p className="clone-options-summary">{optionsSummary}</p>}
          <CollapsibleTrigger className="clone-options-toggle ui-structural-button" aria-expanded={showOptions} aria-label={showOptions ? '收起选项' : '选项'}>
            <span>{showOptions ? '收起选项' : '选项'}</span>
            <Icon name={showOptions ? 'caretUp' : 'caretDown'} size={14} />
          </CollapsibleTrigger>
        </header>
        <CollapsibleContent className="clone-options">
          <div className="clone-shared-settings">
            <ToggleGroupRoot
              className="clone-provider-toggle"
              type="single"
              value={ttsDraft.provider}
              disabled={busy}
              onValueChange={provider => {
                if (!provider) return
                setTtsDraft(current => ({
                  ...current,
                  provider,
                  model: resolveCloneModel(provider, current.model),
                }))
              }}
              aria-label="语音服务"
            >
              {cloneProviderOptions(cloneProviders).map(item => (
                <ToggleGroupItem key={item.value} value={item.value} disabled={busy}>
                  {item.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroupRoot>
            <div className="clone-model-field">
              <span>模型</span>
              <Select
                className="clone-model-select"
                aria-label="模型"
                value={resolveCloneModel(ttsDraft.provider, ttsDraft.model)}
                disabled={busy}
                onValueChange={model => {
                  if (model) setTtsDraft(current => ({ ...current, model }))
                }}
                options={modelOptions}
              />
            </div>
            {providerInfo.configured === false && (
              <small className="voice-field-hint"><Icon name="info" size={14} />到设置 → 账号与密钥申请开通后再提取。</small>
            )}
            {activeProvider?.leaves_device && (
              <p className="voice-field-hint" role="status">
                <Icon name="info" size={14} />{dataBoundaryCopy(activeProvider.data_boundary).label}。配音和朗读可改用本机 Piper / 系统语音。
              </p>
            )}
            {activeProvider?.sample_transport === 'public_url_required' && (
              <p className="voice-field-hint" role="status">
                <Icon name="info" size={14} />需要公网录音地址，请设置 <code>VOICE_SAMPLE_PUBLIC_BASE_URL</code>。
              </p>
            )}
            {!!tips.length && (
              <details className="voice-tips-fold">
                <summary><Icon name="info" size={14} />录音建议<Icon name="caretDown" size={12} /></summary>
                <ul>
                  {tips.map(tip => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </CollapsibleContent>
      </CollapsibleRoot>
      {success && <p className="studio-success" role="status">{success}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <div className="clone-workbench">
        <RecordingClipEditor
          open={open}
          disabled={busy}
          onSampleReady={(blob) => {
            setSampleBlob(blob)
            setSampleReady(Boolean(blob))
            setSuccess('')
          }}
        />

        <div className="voice-clone-form voice-recorded-clone-form">
          <label className="voice-field">
            <span>名称</span>
            <input value={label} disabled={busy} onChange={event => setLabel(event.target.value)} />
          </label>
          <Button
            variant="primary"
            className="voice-clone-submit"
            disabled={busy || !label.trim() || !sampleReady || !sampleBlob || !activeProvider?.can_enroll}
            onClick={cloneRecordedVoice}
          >
            {pendingAction === 'clone' ? '提取中…' : '开始提取音色'}
          </Button>
          {!activeProvider && <small className="voice-field-hint">当前服务无法克隆，请换一个。</small>}
          {activeProvider && !activeProvider.can_enroll && (
            <small className="voice-field-hint">此服务只支持导入音色 ID。</small>
          )}
        </div>
      </div>

      <details className="voice-import-form">
        <summary><Icon name="key" size={14} />导入音色 ID<Icon name="caretDown" size={12} /></summary>
        <div className="voice-import-row">
          <label className="voice-field">
            <span>音色 ID</span>
            <input
              value={ttsDraft.voice}
              disabled={busy}
              onChange={event => setTtsDraft(current => ({
                ...current,
                voice: event.target.value,
              }))}
              placeholder="粘贴 ID"
              title={ttsDraft.voice}
              spellCheck={false}
            />
          </label>
          <Button
            variant="primary"
            className="voice-clone-submit"
            disabled={busy || !String(ttsDraft.voice || '').trim()}
            onClick={applyTts}
          >
            {pendingAction === 'apply' ? '应用中…' : '应用并重启'}
          </Button>
        </div>
      </details>
    </div>
  )
}

export default function VoiceStudioPanel({
  open,
  onOpenDemos,
  onOpenSettings,
  onOpenConversation,
  onOpenLibrary,
  demoDraft,
  runtime,
  nativeGatewayReady = false,
  nativeEnvironment,
  onRuntimeChange,
  onModeSwitching,
  onConversationVoiceSelected,
  initialView = defaultVoiceStudioView(),
  viewEpoch = 0,
  onViewChange,
}) {
  const [view, setViewState] = useState(() => resolveVoiceStudioView(readStoredStudioView() || initialView))
  const [podcastForm, setPodcastForm] = useState(() => resolvePodcastForm(initialView, readStoredPodcastForm()))
  const [mediaForm, setMediaForm] = useState(() => resolveMediaForm(initialView, readStoredMediaForm()))
  const applyPodcastForm = form => {
    writeStoredPodcastForm(form)
    setPodcastForm(form)
  }
  const applyMediaForm = form => {
    writeStoredMediaForm(form)
    setMediaForm(form)
  }
  const setView = next => {
    const resolved = resolveVoiceStudioView(next)
    writeStoredStudioView(resolved)
    const form = podcastFormFromView(next)
    if (form) applyPodcastForm(form)
    const nextMedia = mediaFormFromView(next)
    if (nextMedia) applyMediaForm(nextMedia)
    setViewState(resolved)
  }
  const [preferredProfile, setPreferredProfile] = useState(null)
  const [hasOpened, setHasOpened] = useState(false)
  const panelRef = useRef(null)
  useEffect(() => { if (open) setHasOpened(true) }, [open])

  useEffect(() => {
    if (!open) return
    const source = viewEpoch ? initialView : (readStoredStudioView() || initialView)
    const resolved = resolveVoiceStudioView(source)
    const form = resolvePodcastForm(initialView, readStoredPodcastForm())
    const nextMedia = resolveMediaForm(initialView, readStoredMediaForm())
    writeStoredStudioView(resolved)
    writeStoredPodcastForm(form)
    writeStoredMediaForm(nextMedia)
    setViewState(resolved)
    setPodcastForm(form)
    setMediaForm(nextMedia)
  }, [open, initialView, viewEpoch])

  useEffect(() => {
    if (open) onViewChange?.(view)
  }, [open, view, onViewChange])

  useEffect(() => {
    panelRef.current?.scrollTo?.(0, 0)
  }, [view])

  if (!open && !hasOpened) return null

  const needsCloudSetup = nativeEnvironment && !nativeEnvironment.services?.DASHSCOPE_API_KEY && !nativeGatewayReady

  return (
    <div hidden={!open} className="settings-drawer voice-studio-drawer" aria-label="语音工作室">
      <div className="settings-panel settings-panel-wide voice-studio-panel" ref={panelRef}>
        <div className="voice-studio-shell">
        <div className="voice-studio-tabs-scroller">
        <nav className="voice-studio-tabs" aria-label="语音工作室工作区" role="tablist">
          {/* Shown only when the labeled app rail hides verticals (≤860px). */}
          {STUDIO_TABS.map(([value, label, icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`studio-tab-${value}`}
              aria-controls={`studio-panel-${value}`}
              aria-selected={view === value}
              aria-label={label}
              title={label}
              tabIndex={view === value ? 0 : -1}
              onKeyDown={event => {
                const tabs = [...event.currentTarget.parentElement.querySelectorAll('[role="tab"]')]
                const index = tabs.indexOf(event.currentTarget)
                const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
                if (next < 0) return
                event.preventDefault()
                tabs[next].click()
                tabs[next].focus()
              }}
              onClick={() => setView(value)}
            >
              <Icon name={icon} size={20} />
              <span className="ui-sr-only">{label}</span>
            </button>
          ))}
        </nav>
        </div>

        <div className="voice-studio-stage">
        {needsCloudSetup && !['overview', 'podcast', 'catalogue', 'transcribe', 'singing'].includes(view) && <div className="studio-setup-note" role="status"><p>本地录音、裁剪和系统朗读已可使用。当前页面的云端能力请到设置开通对应服务。</p><button type="button" className="voice-text-btn" onClick={onOpenSettings}>前往设置开通服务 →</button></div>}
        <section role="tabpanel" id="studio-panel-overview" aria-labelledby="studio-tab-overview" hidden={view !== 'overview'}><StudioOverview open={open && view === 'overview'} onNavigate={setView} onOpenSettings={onOpenSettings} onOpenDemos={onOpenDemos} onOpenConversation={onOpenConversation} onOpenLibrary={onOpenLibrary} environment={nativeEnvironment}/></section>
        <section role="tabpanel" id="studio-panel-podcast" aria-labelledby="studio-tab-podcast" hidden={view !== 'podcast'}>
          <PodcastPanel
            open={open && view === 'podcast'}
            form={podcastForm}
            onFormChange={applyPodcastForm}
            demoDraft={demoDraft}
            nativeEnvironment={nativeEnvironment}
            preferredProfile={preferredProfile}
            runtime={runtime}
            nativeGatewayReady={nativeGatewayReady}
            onOpenGallery={() => setView('gallery')}
            onOpenClone={() => setView('clone')}
          />
        </section>

        <section role="tabpanel" id="studio-panel-gallery" aria-labelledby="studio-tab-gallery" hidden={view !== 'gallery'}>
          <VoiceGallery
            onUseVoice={profile => { setPreferredProfile(profile); setView('launchpad') }}
            onConversationVoiceSelected={onConversationVoiceSelected}
            onOpenDesign={() => setView('design')}
            onOpenClone={() => setView('clone')}
            open={open && view === 'gallery' && !needsCloudSetup}
            runtime={runtime}
            nativeGatewayReady={nativeGatewayReady}
            onRuntimeChange={onRuntimeChange}
            onModeSwitching={onModeSwitching}
          />
        </section>

        <section role="tabpanel" id="studio-panel-design" aria-labelledby="studio-tab-design" hidden={view !== 'design'}><VoiceDesignPanel open={open && view === 'design'} onUseVoice={profile => { setPreferredProfile(profile); setView('launchpad') }} /></section>
        <section role="tabpanel" id="studio-panel-clone" aria-labelledby="studio-tab-clone" hidden={view !== 'clone'}>
          <ClonePage
            nativeEnvironment={nativeEnvironment}
            open={open && view === 'clone'}
            serviceReady={!needsCloudSetup}
            runtime={runtime}
            onRuntimeChange={onRuntimeChange}
            onModeSwitching={onModeSwitching}
          />
        </section>
        <section role="tabpanel" id="studio-panel-transcribe" aria-labelledby="studio-tab-transcribe" hidden={view !== 'transcribe'}>
          <MediaPanel
            open={open && view === 'transcribe'}
            form={mediaForm}
            onFormChange={applyMediaForm}
            needsCloudSetup={needsCloudSetup}
            onOpenSettings={onOpenSettings}
          />
        </section>
        <section role="tabpanel" id="studio-panel-translate" aria-labelledby="studio-tab-translate" hidden={view !== 'translate'}><LiveTranslatePanel open={open && view === 'translate'} /></section>
        <section role="tabpanel" id="studio-panel-singing" aria-labelledby="studio-tab-singing" hidden={view !== 'singing'}><SingingPanel open={open && view === 'singing'} onOpenSettings={onOpenSettings || (() => setView('catalogue'))} /></section>
        <section role="tabpanel" id="studio-panel-catalogue" aria-labelledby="studio-tab-catalogue" hidden={view !== 'catalogue'}>
          <button type="button" className="voice-text-btn" onClick={onOpenSettings}>全局设置：本地 Agent 与服务配置 →</button>
          <ModelCataloguePanel key={runtime?.gatewayInstanceId || (runtime?.ok ? 'ready' : 'offline')} showHeading={false} environment={nativeEnvironment} connect={!needsCloudSetup} />
        </section>
        </div>
        </div>
      </div>
    </div>
  )
}
