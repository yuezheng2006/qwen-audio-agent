import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookMarked,
  BookOpen,
  FileText,
  Film,
  Fingerprint,
  House,
  LibraryBig,
  Mic,
  Music2,
  Play,
  Plus,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react'
import StudioWorkbench from './studio/StudioWorkbench.jsx'
import VoiceGallery from './VoiceGallery.jsx'
import './clone-story.css'
import { parseStoryProject, serializeStoryProject, STORY_PROJECT_MAX_BYTES, STORY_MAX_SEGMENTS } from './story-project.js'
import { cloneProviderInfo } from './clone-provider-labels.js'
import VoiceDesignPanel from './VoiceDesignPanel.jsx'
import ReadingPanel from './ReadingPanel.jsx'
import TranscriptionPanel from './TranscriptionPanel.jsx'
import SingingPanel from './SingingPanel.jsx'
import StudioOverview from './StudioOverview.jsx'
import NativeSamplePreview from './NativeSamplePreview.jsx'
import WaveformPlayer from './audio-ui/WaveformPlayer.jsx'
import { isNativeClient, synthesizeNativeSpeech } from './desktop-bridge.js'
import { acquireMicrophoneStream } from './audio-devices.js'
import MediaWorkspacePanel from './MediaWorkspacePanel.jsx'
import ModelCataloguePanel from './ModelCataloguePanel.jsx'
import {
  friendlyVoiceName,
  recommendedVoiceProfiles,
} from './voice-gallery.js'
import { defaultVoiceStudioView, resolveVoiceStudioView } from './voice-studio-launchpad.js'

const STUDIO_TABS = [
  ['overview', '首页', House],
  ['launchpad', '合成', Mic],
  ['gallery', '声音库', LibraryBig],
  ['design', '声音设计', Wand2],
  ['clone', '声音克隆', Fingerprint],
  ['stories', '故事', BookOpen],
  ['reading', '有声读物', BookMarked],
  ['transcribe', '转录与字幕', FileText],
  ['singing', '歌曲创作', Music2],
  ['dub', '视频配音', Film],
  ['catalogue', '模型与配置', SlidersHorizontal],
]
import {
  blobToDataUrl,
  clampClipRange,
  decodeAudioClip,
  formatRecordingTime,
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

  return (
    <section className="voice-recorder" aria-label="录制声音样本">
      <div className="voice-clone-card-head">
        <strong>添加声音样本</strong>
        <p className={recording ? 'recording-indicator live' : 'recording-indicator'}>
          {recording ? `录音中 ${formatRecordingTime(elapsed)}` : duration ? `样本 ${formatRecordingTime(duration)}` : '录音或上传 5–15 秒清晰人声。'}
        </p>
      </div>
      {!rawBlob && !recording && (
        <div className="voice-source-switch" role="tablist" aria-label="声音样本来源">
          <button type="button" role="tab" aria-selected={sourceMode === 'record'} className={sourceMode === 'record' ? 'active' : ''} onClick={() => setSourceMode('record')}>录音</button>
          <button type="button" role="tab" aria-selected={sourceMode === 'upload'} className={sourceMode === 'upload' ? 'active' : ''} onClick={() => setSourceMode('upload')}>上传音频</button>
        </div>
      )}
      {sourceMode === 'record' && (
        <div className="voice-recorder-actions">
          <button
            type="button"
            className={recording ? 'voice-danger-btn' : 'voice-primary-btn'}
            disabled={busy || disabled}
            onClick={recording ? stopRecording : startRecording}
          >
            <span className="record-dot" aria-hidden="true" />
            {recording ? '停止录音' : busy ? '正在准备…' : '开始录音'}
          </button>
        </div>
      )}
      {recording && (
        <div className="voice-recording-live" role="status" aria-live="polite">
          <div className="voice-recording-wave" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index} style={{ '--wave-delay': `${index * 55}ms`, '--wave-height': `${10 + ((index * 7) % 18)}px` }} />)}</div>
          <div><strong>正在录音</strong><span>请自然说话，建议 5–15 秒</span></div>
          <output aria-label="录音时长">{formatRecordingTime(elapsed)}</output>
        </div>
      )}
      {sourceMode === 'upload' && !rawBlob && (
        <label className="voice-upload-dropzone">
          <input type="file" disabled={busy || disabled} accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac,.webm" onChange={ingestAudioFile} />
          <strong>选择音频文件</strong>
          <span>支持 WAV、MP3、M4A、FLAC、OGG、WebM</span>
        </label>
      )}
      {rawBlob && !recording && <button type="button" className="voice-text-btn" disabled={busy || disabled} onClick={() => { sampleRevision.current += 1; previewAudioRef.current?.pause(); setRawBlob(null); setRawUrl(''); setClipUrl(''); setSampleBlob(null); setDuration(0); onSampleReady?.(null) }}>重新选择或录制</button>}
      {rawBlob && rawUrl && (isNativeClient() ? <NativeSamplePreview blob={sampleBlob || rawBlob} open={open} /> : <audio ref={previewAudioRef} className="voice-recorded-audio" controls src={clipUrl || rawUrl} />)}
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
            <button type="button" className="voice-secondary-btn" disabled={busy || disabled || clip.end <= clip.start} onClick={previewClip}>
              {busy ? '处理中…' : '应用裁剪并试听'}
            </button>
            <button type="button" className="voice-text-btn" disabled={busy || disabled || !sampleBlob || clip.end <= clip.start} onClick={downloadClip}>下载 WAV</button>
          </div>
        </div>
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
  const [ttsDraft, setTtsDraft] = useState({
    provider: runtime?.cascade?.ttsProvider || 'dashscope',
    model: runtime?.cascade?.tts || '',
    voice: runtime?.cascade?.voice || runtime?.realtimeVoice || '',
  })
  const [voiceCapabilities, setVoiceCapabilities] = useState(null)
  const [busy, setBusy] = useState(false)
  const [pendingAction, setPendingAction] = useState('')
  const [error, setError] = useState('')
  const [sampleBlob, setSampleBlob] = useState(null)
  const [sampleReady, setSampleReady] = useState(false)
  const [success, setSuccess] = useState('')
  const [label, setLabel] = useState('我的声音')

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
    setTtsDraft({
      provider: runtime?.cascade?.ttsProvider || 'dashscope',
      model: runtime?.cascade?.tts || '',
      voice: runtime?.cascade?.voice || runtime?.realtimeVoice || '',
    })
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

  return (
    <div className="voice-studio-body voice-clone-body">
      {success && <p className="studio-success" role="status">{success}</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <p className="voice-clone-lead">录制或上传 5–15 秒清晰人声，裁剪后提取音色。仅使用你有权使用的声音。</p>

      <div className="clone-shared-settings">
        <label className="voice-field">
          <span>语音服务</span>
          <select
            value={ttsDraft.provider}
            disabled={busy}
            onChange={event => setTtsDraft(current => ({
              ...current,
              provider: event.target.value,
            }))}
          >
            {cloneProviders.map(id => (
              <option key={id} value={id}>{cloneProviderInfo(id, nativeEnvironment?.services).label} · {cloneProviderInfo(id, nativeEnvironment?.services).status}</option>
            ))}
          </select>
        </label>
        <details className="clone-advanced-model">
          <summary>高级：指定模型</summary>
          <label className="voice-field">
            <span>模型</span>
            <input
              value={ttsDraft.model}
              disabled={busy}
              onChange={event => setTtsDraft(current => ({
                ...current,
                model: event.target.value,
              }))}
              placeholder="服务默认"
              title={ttsDraft.model}
              spellCheck={false}
            />
          </label>
          <small className="voice-field-hint">留空使用服务默认模型；已有音色 ID 需与对应模型兼容。</small>
        </details>
        <small className="voice-field-hint">
          {cloneProviderInfo(ttsDraft.provider, nativeEnvironment?.services).description}
          {' '}
          {cloneProviderInfo(ttsDraft.provider, nativeEnvironment?.services).status}。
          {cloneProviderInfo(ttsDraft.provider, nativeEnvironment?.services).configured === false ? '请到设置 → 账号与密钥填写。' : '已填写不代表已验证有效性或账户权限。'}
        </small>
      </div>

      {activeProvider?.sample_transport === 'public_url_required' && (
        <div className="voice-clone-requirement" role="status">
          <strong>还差一步：配置录音访问地址</strong>
          <p>当前语音服务需要从公网读取录音。请先设置 <code>VOICE_SAMPLE_PUBLIC_BASE_URL</code>，再通过 HTTPS 隧道或反向代理暴露 Gateway。</p>
        </div>
      )}

      {!!tips.length && (
        <details className="voice-tips-fold">
          <summary>录音建议</summary>
          <ul>
            {tips.map(tip => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </details>
      )}

      <RecordingClipEditor open={open} disabled={busy} onSampleReady={(blob) => {
        setSampleBlob(blob)
        setSampleReady(Boolean(blob))
        setSuccess('')
      }} />

      <div className="voice-clone-form voice-recorded-clone-form">
        <div className="voice-clone-card-head">
          <strong>提取音色</strong>
          <p>用裁剪后的录音创建你的声音。</p>
        </div>
        <label className="voice-field">
          <span>名称</span>
          <input value={label} disabled={busy} onChange={event => setLabel(event.target.value)} />
        </label>
        <button
          className="voice-primary-btn voice-clone-submit"
          type="button"
          disabled={busy || !label.trim() || !sampleReady || !sampleBlob || !activeProvider?.can_enroll}
          onClick={cloneRecordedVoice}
        >
          {pendingAction === 'clone' ? '提取中…' : '开始提取音色'}
        </button>
        {!sampleReady && <small className="voice-field-hint">先录制或上传样本，再点击「应用裁剪并试听」。</small>}
        {!activeProvider && <small className="voice-field-hint">当前服务未返回克隆能力，请检查连接或选择其他语音服务。</small>}
        {activeProvider && !activeProvider.can_enroll && (
          <small className="voice-field-hint">当前语音服务只支持导入已有音色 ID，不能在此注册新音色。</small>
        )}
      </div>

      <details className="voice-clone-form voice-import-form">
        <summary>已有音色？导入音色 ID</summary>
        <p className="voice-field-hint">此操作会修改对话音色并重启语音服务。仅保存新克隆请用上方流程。</p>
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
              placeholder="粘贴音色 ID"
              title={ttsDraft.voice}
              spellCheck={false}
            />
          </label>
          <button
            className="voice-primary-btn voice-clone-submit"
            type="button"
            disabled={busy || !String(ttsDraft.voice || '').trim()}
            onClick={applyTts}
          >
            {pendingAction === 'apply' ? '应用中…' : '应用并重启'}
          </button>
        </div>
      </details>
    </div>
  )
}

function StoryPage({ open, onOpenGallery }) {
  const [profiles, setProfiles] = useState([])
  const [pendingProject, setPendingProject] = useState(null)
  const [projectNotice, setProjectNotice] = useState('')
  const [segments, setSegments] = useState([
    { id: 'narrator', speaker: '旁白', text: '', profileId: '' },
    { id: 'speaker-a', speaker: '角色 A', text: '', profileId: '' },
  ])
  const [audioUrl, setAudioUrl] = useState('')
  const [report, setReport] = useState(null)
  const [generatedDraft, setGeneratedDraft] = useState('')
  const draftChanged = Boolean(audioUrl && generatedDraft !== JSON.stringify(segments))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
      .then(readJson)
      .then(payload => {
        if (!cancelled) setProfiles(recommendedVoiceProfiles(payload.profiles || []).filter(profile => (profile.status === 'ready' || profile.status === 'confirmed') && profile.provider === 'dashscope'))
      })
      .catch(err => { if (!cancelled) setError(err.message) })
    return () => { cancelled = true }
  }, [open])

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl) }, [audioUrl])

  const updateSegment = (index, patch) => setSegments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))
  const addSegment = () => setSegments(current => current.length >= STORY_MAX_SEGMENTS ? current : [...current, { id: crypto.randomUUID(), speaker: `角色 ${current.length + 1}`, text: '', profileId: '' }])
  const removeSegment = index => setSegments(current => current.length <= 1 ? current : current.filter((_, itemIndex) => itemIndex !== index))

  const moveSegment = (index, offset) => setSegments(current => {
    const target = index + offset
    if (target < 0 || target >= current.length) return current
    const next = [...current]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  })

  const exportProject = () => {
    try {
      const url = URL.createObjectURL(new Blob([serializeStoryProject(segments)], { type: 'application/json' }))
      const link = document.createElement('a'); link.href = url; link.download = '聆界-故事项目.json'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setProjectNotice('项目已导出，包含台词和音色关联；音频请单独下载。')
    } catch (reason) { setError(reason.message) }
  }
  const importProject = async file => {
    if (!file || busy) return
    try {
      if (file.size > STORY_PROJECT_MAX_BYTES) throw new Error('故事项目不能超过 4 MB。')
      const parsed = parseStoryProject(await file.text())
      setPendingProject(parsed); setError('')
    } catch (reason) { setError(reason.message) }
  }
  const applyProject = () => {
    setSegments(pendingProject); setPendingProject(null); setError('')
    setProjectNotice('项目已载入。找不到的音色需重新选择，确认后再生成。')
  }
  const missingProfiles = segments.some(item => item.profileId && !profiles.some(profile => profile.id === item.profileId))

  const generate = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(apiUrl('voice/story'), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: segments.map(item => ({ speaker: item.speaker, text: item.text, profile_id: item.profileId })),
        }),
      })
      const payload = await readJson(response)
      if (audioUrl) URL.revokeObjectURL(audioUrl)
      const bytes = Uint8Array.from(atob(payload.audio_base64), char => char.charCodeAt(0))
      const nextUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
      setAudioUrl(nextUrl)
      setReport({ ...payload.report, segment_count: segments.length })
      setGeneratedDraft(JSON.stringify(segments))
    } catch (err) {
      setError(err.message || '故事合成失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="voice-studio-body story-body">
      <div className="story-intro">
        <div><p>按顺序写下角色台词，为每段选择音色，再合成为一条故事音频。</p></div>
        <div className="story-project-tools"><button type="button" className="studio-quiet-button" disabled={busy} onClick={exportProject}>导出项目</button><label className="story-project-import">导入项目<input type="file" aria-label="导入故事项目" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void importProject(file) }} /></label><button type="button" className="studio-quiet-button" onClick={onOpenGallery}>管理音色</button></div>
      </div>
      {pendingProject && <div className="story-project-confirm" role="region" aria-label="确认导入故事项目"><p>载入 {pendingProject.length} 段台词将替换当前草稿。需要保留时，请先导出当前项目。</p><button type="button" disabled={busy} onClick={applyProject}>替换当前草稿</button><button type="button" onClick={() => setPendingProject(null)}>取消导入</button></div>}
      {projectNotice && <p role="status">{projectNotice}</p>}
      {missingProfiles && <p role="status">项目中的部分音色在当前声音库不存在，请重新选择。</p>}
      <div className="story-actions">
        <span className="story-draft-count">{segments.length} / {STORY_MAX_SEGMENTS} 段台词{draftChanged ? ' · 文稿已修改，需重新生成' : ''}</span>
        <button type="button" className="studio-quiet-button" onClick={addSegment} disabled={busy || segments.length >= STORY_MAX_SEGMENTS}>＋ 添加段落</button>
        <button type="button" className="studio-generate-button" disabled={busy || missingProfiles || !profiles.length || segments.some(item => !item.speaker.trim() || !item.text.trim() || !item.profileId)} onClick={generate}>
          <Play size={17} fill="currentColor" /> {busy ? '合成中…' : '生成故事音频'}
        </button>
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}
      {!profiles.length && <div className="studio-empty-voices">暂无可用于故事合成的通义语音音色，请先到声音库创建或导入。</div>}
      <div className="story-segments">
        {segments.map((segment, index) => (
          <article className="story-segment" key={segment.id}>
            <div className="story-segment-index">{String(index + 1).padStart(2, '0')}</div>
            <div className="story-segment-fields">
              <div className="story-segment-meta">
                <input disabled={busy} aria-label={`第 ${index + 1} 段角色`} value={segment.speaker} onChange={event => updateSegment(index, { speaker: event.target.value })} placeholder="角色名" />
                <select disabled={busy} aria-label={`第 ${index + 1} 段音色`} value={segment.profileId} onChange={event => updateSegment(index, { profileId: event.target.value })}>
                  <option value="">选择音色</option>
                  {segment.profileId && !profiles.some(profile => profile.id === segment.profileId) && <option value={segment.profileId} disabled>音色不可用，请重选</option>}
                  {profiles.map(profile => <option key={profile.id} value={profile.id}>{friendlyVoiceName(profile)}</option>)}
                </select>
                <div className="story-segment-tools">
                <button type="button" className="studio-icon-button" disabled={busy || index === 0} onClick={() => moveSegment(index, -1)} aria-label={`上移第 ${index + 1} 段`}>↑</button>
                <button type="button" className="studio-icon-button" disabled={busy || index === segments.length - 1} onClick={() => moveSegment(index, 1)} aria-label={`下移第 ${index + 1} 段`}>↓</button>
                <button type="button" className="studio-icon-button ui-button--danger" onClick={() => removeSegment(index)} disabled={busy || segments.length <= 1} aria-label={`删除第 ${index + 1} 段`}>×</button>
                </div>
              </div>
              <textarea disabled={busy} aria-label={`第 ${index + 1} 段文本`} value={segment.text} onChange={event => updateSegment(index, { text: event.target.value })} placeholder="输入这一段台词…" rows={3} />
            </div>
          </article>
        ))}
      </div>

      {audioUrl && <div className="story-result"><strong>{draftChanged ? '上次生成结果' : '当前文稿的生成结果'}</strong>{draftChanged && <p role="status">下方音频对应上次合成的文稿，不包含刚才的修改。</p>}<WaveformPlayer src={audioUrl} open={open} label="故事结果" /><a href={audioUrl} download="聆界-故事.wav">下载故事音频</a><small>{report?.segment_count || '—'} 段台词 · {report?.speaker_count || '—'} 个角色</small></div>}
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
  const [view, setView] = useState(() => resolveVoiceStudioView(initialView))
  const [preferredProfile, setPreferredProfile] = useState(null)
  const [hasOpened, setHasOpened] = useState(false)
  const panelRef = useRef(null)
  useEffect(() => { if (open) setHasOpened(true) }, [open])

  useEffect(() => {
    if (!open) return
    setView(resolveVoiceStudioView(initialView))
  }, [open, initialView, viewEpoch])

  useEffect(() => {
    if (open) onViewChange?.(view)
  }, [open, view, onViewChange])

  useEffect(() => {
    panelRef.current?.scrollTo?.(0, 0)
  }, [view])

  if (!open && !hasOpened) return null

  const needsCloudSetup = nativeEnvironment && !nativeEnvironment.services?.DASHSCOPE_API_KEY && !nativeGatewayReady
  const title = view === 'overview'
    ? '首页'
    : view === 'gallery'
    ? '声音库'
    : view === 'design'
      ? '声音设计'
    : view === 'clone'
      ? '声音克隆'
      : view === 'stories'
        ? '故事'
      : view === 'dub'
        ? '视频配音'
        : view === 'transcribe'
          ? '转录与字幕'
        : view === 'singing'
          ? '歌曲创作'
        : view === 'reading'
          ? '有声读物'
        : view === 'catalogue'
          ? '模型与配置'
          : '合成'

  return (
    <div hidden={!open} className="settings-drawer voice-studio-drawer" aria-label="语音工作室">
      <div className="settings-panel settings-panel-wide voice-studio-panel" ref={panelRef}>
        {view !== 'overview' && <header className="voice-studio-header">
          <div className="voice-studio-header-main">
            <div className="voice-studio-title-stack">
              <span className="voice-studio-kicker">声音创作</span>
              <h2>{title}</h2>
            </div>
          </div>
          {onOpenDemos && <button type="button" className="ui-button--sm" onClick={onOpenDemos}>样本与演示</button>}
        </header>}

        <div className="voice-studio-shell">
        <nav className="voice-studio-tabs" aria-label="语音工作室工作区" role="tablist">
          {/* Shown only when the labeled app rail hides verticals (≤860px). */}
          {STUDIO_TABS.map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`studio-tab-${value}`}
              aria-controls={`studio-panel-${value}`}
              aria-selected={view === value}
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
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="voice-studio-stage">
        {needsCloudSetup && !['overview', 'launchpad', 'catalogue', 'reading', 'transcribe', 'singing'].includes(view) && <div className="studio-setup-note" role="status"><p>本地录音、裁剪和系统朗读已可使用。当前页面的云端能力需要先配置语音服务。</p><button type="button" className="voice-text-btn" onClick={() => setView('catalogue')}>前往模型与配置 →</button></div>}
        <section role="tabpanel" id="studio-panel-overview" aria-labelledby="studio-tab-overview" hidden={view !== 'overview'}><StudioOverview open={open && view === 'overview'} onNavigate={setView} onOpenSettings={onOpenSettings} onOpenDemos={onOpenDemos} onOpenConversation={onOpenConversation} onOpenLibrary={onOpenLibrary} environment={nativeEnvironment}/></section>
        <section role="tabpanel" id="studio-panel-launchpad" aria-labelledby="studio-tab-launchpad" hidden={view !== 'launchpad'}>
          <StudioWorkbench
            demoDraft={demoDraft}
            open={open && view === 'launchpad'}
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
        <section role="tabpanel" id="studio-panel-stories" aria-labelledby="studio-tab-stories" hidden={view !== 'stories'}><StoryPage open={open && view === 'stories' && !needsCloudSetup} onOpenGallery={() => setView('gallery')} /></section>
        <section role="tabpanel" id="studio-panel-transcribe" aria-labelledby="studio-tab-transcribe" hidden={view !== 'transcribe'}><TranscriptionPanel open={open && view === 'transcribe'} /></section>
        <section role="tabpanel" id="studio-panel-singing" aria-labelledby="studio-tab-singing" hidden={view !== 'singing'}><SingingPanel open={open && view === 'singing'} onOpenSettings={onOpenSettings || (() => setView('catalogue'))} /></section>
        <section role="tabpanel" id="studio-panel-reading" aria-labelledby="studio-tab-reading" hidden={view !== 'reading'}><ReadingPanel open={open && view === 'reading'} embedded /></section>
        <section role="tabpanel" id="studio-panel-dub" aria-labelledby="studio-tab-dub" hidden={view !== 'dub'}><MediaWorkspacePanel open={open && view === 'dub' && !needsCloudSetup} /></section>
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
