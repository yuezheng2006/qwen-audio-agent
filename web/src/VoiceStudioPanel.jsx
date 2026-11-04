import VoiceCreationWorkspace from './VoiceCreationWorkspace.jsx'
import { StudioPage } from './ui/StudioPage.jsx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { releaseRecording } from './recording-lifecycle.js'
import { replaceCloneSample } from './clone-sample-transaction.js'
import PodcastPanel from './studio/PodcastPanel.jsx'
import RecordingWaveform from './audio-ui/RecordingWaveform.jsx'
import VoiceGallery from './VoiceGallery.jsx'
import './clone-story.css'
import { cloneModelLabel, cloneModelOptions, cloneProviderInfo, cloneProviderOptions, dataBoundaryCopy, resolveCloneModel } from './clone-provider-labels.js'
import { cloneCallHint, cloneSampleFilename, CLONE_GUIDE_TIPS, CLONE_RECORDING_SCRIPT, CLONE_TARGET_SECONDS, formatCloneClock } from './clone-call.js'
import { Button, CollapsibleContent, CollapsibleRoot, CollapsibleTrigger, Icon, Select, ToggleGroupItem, ToggleGroupRoot } from './ui/index.js'
import VoiceDesignPanel from './VoiceDesignPanel.jsx'
import MediaPanel from './studio/MediaPanel.jsx'
import LiveTranslatePanel from './LiveTranslatePanel.jsx'
import SingingPanel from './SingingPanel.jsx'
import StudioOverview from './StudioOverview.jsx'
import CapabilityMatrix from './CapabilityMatrix.jsx'
import NativeSamplePreview from './NativeSamplePreview.jsx'
import { isLocalClientSurface, isNativeClient } from './desktop-bridge.js'
import {
  localCloneNeedsTranscript,
  pickInstalledCloneModel,
  readLocalModels,
  registerRecordedLocalClone,
  transcribeLocalReference,
} from './local-model-api.js'
import { acquireMicrophoneStream } from './audio-devices.js'
import ModelCataloguePanel from './ModelCataloguePanel.jsx'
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
import { readSurfaceEnabled, surfacePluginEnabled } from './surface-plugins.js'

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
  selectRecorderMimeType,
} from './voice-recorder.js'
import { apiUrl } from './app-paths.js'

const CLONE_PROVIDER_FALLBACKS = ['dashscope', 'fish', 'listenhub', 'minimax', 'gemini']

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

function RecordingClipEditor({ open, disabled = false, blockReason = '', onSampleReady, onCaptureBusy }) {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rawUrl, setRawUrl] = useState('')
  const [rawBlob, setRawBlob] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sourceMode, setSourceMode] = useState('record')
  const [sampleCheck, setSampleCheck] = useState(null)
  const openRef = useRef(open)
  openRef.current = open
  const mountedRef = useRef(true)
  const sampleRevision = useRef(0)
  const microphoneRevision = useRef(0)
  const microphoneRequest = useRef(null)
  const previewAudioRef = useRef(null)
  const replaceInputRef = useRef(null)
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const startedAtRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      sampleRevision.current += 1
      microphoneRevision.current += 1
      microphoneRequest.current?.abort()
      clearInterval(timerRef.current)
      releaseRecording(recorderRef.current, streamRef.current)
      recorderRef.current = null
      streamRef.current = null
    }
  }, [])

  useEffect(() => () => {
    if (rawUrl) URL.revokeObjectURL(rawUrl)
  }, [rawUrl])

  useEffect(() => {
    if (!open) {
      previewAudioRef.current?.pause()
      microphoneRevision.current += 1
      microphoneRequest.current?.abort()
      sampleRevision.current += 1
      clearInterval(timerRef.current)
      releaseRecording(recorderRef.current, streamRef.current)
      recorderRef.current = null
      streamRef.current = null
      setRecording(false)
      setBusy(false)
    }
  }, [open])

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }

  useEffect(() => {
    onCaptureBusy?.(busy || recording)
  }, [busy, recording, onCaptureBusy])

  const acceptAudioBlob = async blob => {
    if (!blob || !mountedRef.current) return
    const revision = ++sampleRevision.current
    const isCurrent = () => mountedRef.current && sampleRevision.current === revision
    setBusy(true)
    setError('')
    try {
      await replaceCloneSample(blob, {
        decode: async data => {
          const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext
          if (!Context) throw new Error('当前环境无法解码检查音频，请使用桌面客户端或支持 Web Audio 的浏览器。')
          return new Context(1, 1, 44100).decodeAudioData(data)
        },
        isCurrent,
        commit: (sample, report) => {
          const url = URL.createObjectURL(sample)
          previewAudioRef.current?.pause()
          setRawUrl(url)
          setRawBlob(sample)
          setSampleCheck(report)
          setDuration(report.duration)
          onSampleReady?.(sample, report.duration)
        },
      })
    } catch (err) {
      if (isCurrent()) setError(`${err.message}${rawBlob ? ' 上一份声音样本已保留。' : ''}`)
    } finally {
      if (isCurrent()) setBusy(false)
    }
  }

  const startRecording = async () => {
    if (busy || disabled || !openRef.current) return
    setSourceMode('record')
    setError('')
    const request = ++microphoneRevision.current
    microphoneRequest.current?.abort()
    const controller = new AbortController()
    microphoneRequest.current = controller
    previewAudioRef.current?.pause()
    if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      setError('当前浏览器不支持录音，请使用最新版 Chrome、Safari 或 Edge。')
      return
    }
    setBusy(true)
    try {
      const stream = await acquireMicrophoneStream(navigator.mediaDevices, {}, { signal: controller.signal })
      if (!mountedRef.current || !openRef.current || request !== microphoneRevision.current) { stream.getTracks().forEach(track => track.stop()); return }
      streamRef.current = stream
      const mimeType = selectRecorderMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const chunks = []
      streamRef.current = stream
      recorderRef.current = recorder
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data)
      }
      let failed = false
      recorder.onerror = () => {
        if (!mountedRef.current || request !== microphoneRevision.current) return
        failed = true
        clearInterval(timerRef.current)
        stopTracks()
        if (mountedRef.current) {
          setRecording(false)
          setError('录音中断，请检查麦克风后重试。已有声音样本已保留。')
        }
      }
      recorder.onstop = () => {
        if (!mountedRef.current || request !== microphoneRevision.current) return
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        clearInterval(timerRef.current)
        if (!failed) void acceptAudioBlob(blob)
        setRecording(false)
        stopTracks()
      }
      startedAtRef.current = Date.now()
      recorder.start(250)
      setElapsed(0)
      setRecording(true)
      clearInterval(timerRef.current)
      timerRef.current = setInterval(() => {
        const seconds = (Date.now() - startedAtRef.current) / 1000
        setElapsed(Math.min(seconds, CLONE_TARGET_SECONDS))
        if (seconds >= CLONE_TARGET_SECONDS && recorderRef.current?.state === 'recording') recorderRef.current.stop()
      }, 100)
    } catch (err) {
      if (mountedRef.current && request === microphoneRevision.current) {
        releaseRecording(recorderRef.current, streamRef.current)
        recorderRef.current = null
        streamRef.current = null
        setError(err?.name === 'NotAllowedError'
          ? '录音权限被拒绝，请在浏览器设置中允许麦克风。'
          : err?.name === 'TimeoutError' ? err.message : '无法开始录音，请检查麦克风设备。')
      }
    } finally {
      if (mountedRef.current && request === microphoneRevision.current) setBusy(false)
    }
  }

  const ingestAudioFile = event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy || disabled) return
    if (!file.size || file.size > 5 * 1024 * 1024) { setError('请选择非空且不超过 5 MB 的音频文件。'); return }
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

  const downloadSample = () => {
    if (!rawBlob) return
    const url = URL.createObjectURL(rawBlob)
    const link = document.createElement('a')
    link.href = url
    link.download = cloneSampleFilename(rawBlob)
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  const hasSample = Boolean(rawBlob)
  const hint = cloneCallHint({ recording, busy, sourceMode, hasSample })
  const showUpload = sourceMode === 'upload' && !rawBlob && !recording
  const nativePreview = isNativeClient() && hasSample && !recording
  const showGuide = sourceMode === 'record' && !recording && !hasSample
  const showReadingScript = sourceMode === 'record' && (recording || !hasSample)

  return (
    <section className="voice-recorder clone-capture" aria-label="录制声音样本">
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
            <span>WAV · MP3 · M4A，时长请参考所选服务的要求</span>
          </label>
        ) : (
          <>
            {showReadingScript && (
              <section className={`clone-reading-script${recording ? ' is-recording' : ''}${hasSample ? ' is-complete' : ''}`} aria-label="录音朗读文案">
                <div className="clone-reading-script-head">
                  <strong>按稿朗读</strong>
                  <span>{recording ? '请完整读完这段' : hasSample ? '已录入，可试听或重新录制' : '录音前先看一遍'}</span>
                </div>
                <p>{CLONE_RECORDING_SCRIPT}</p>
                <small>请完整朗读这段文案，不要临场发挥；保持自然语速，句间稍作停顿。</small>
              </section>
            )}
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
              <div className="clone-sample-card" data-recording={recording}>
                <div className="clone-sample-card-heading">
                  <span className="clone-sample-symbol"><Icon name={recording ? 'mic' : 'file'} size={24} /></span>
                  <div><strong>{recording ? '正在录制你的声音' : '声音样本已录入'}</strong><p>{recording ? '保持自然语速，10 秒后自动停止' : '先试听，确认人声清晰、内容完整'}</p></div>
                  <span className="clone-sample-duration" aria-label={recording ? "录音剩余时间" : "样本时长"}>{recording ? `剩余 ${Math.max(0, Math.ceil(CLONE_TARGET_SECONDS - elapsed))} 秒` : formatCloneClock(duration)}</span>
                </div>
                {recording && <div className="clone-live-recording">
                  <RecordingWaveform stream={streamRef.current} />
                  <div className="clone-elapsed-clock" aria-label="已录制时长">{formatCloneClock(elapsed)}</div>
                  <progress className="clone-record-progress" aria-label="录音进度" value={elapsed} max={CLONE_TARGET_SECONDS} />
                </div>}
                {!recording && blockReason && <p className="clone-sample-block" role="status">样本已保留。当前服务暂不可提取，请先切换或配置语音服务。</p>}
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
                {hasSample && <>
                  <input ref={replaceInputRef} hidden type="file" aria-label="更换克隆样本" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac,.webm" disabled={busy || disabled || recording} onChange={ingestAudioFile} />
                  <Button variant="quiet" disabled={busy || disabled || recording} onClick={() => replaceInputRef.current?.click()}>更换音频</Button>
                  <Button variant="quiet" disabled={busy || disabled || recording} onClick={downloadSample}>下载这段录音</Button>
                </>}

                {nativePreview ? (
                  <NativeSamplePreview compact blob={rawBlob} open={open} />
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
                  variant={hasSample && !recording ? 'quiet' : 'primary'}
                  className="clone-capture-record"
                  disabled={busy || disabled}
                  aria-pressed={recording}
                  onClick={recording ? stopRecording : startRecording}
                >
                  {recording ? '停止录音' : hasSample ? '重新录音' : '开始 10 秒录音'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
      {sampleCheck && <details className={`clone-sample-check is-${sampleCheck.status}`} aria-label="克隆样本检查">
        <summary>{sampleCheck.status === 'checking' ? '检查录音中' : sampleCheck.status === 'blocked' ? '请更换录音' : sampleCheck.status === 'warning' ? '这段录音可以再改善' : '基础信号检查完成 · 查看详情'}</summary>
        {sampleCheck.messages.map(message => <p key={message}>{message}</p>)}
        {sampleCheck.metrics && <small>{sampleCheck.duration.toFixed(1)} 秒 · 平均电平 {sampleCheck.metrics.rmsDb} dBFS · 削波采样 {(sampleCheck.metrics.clippedRatio * 100).toFixed(2)}%</small>}
        <small>检查在当前设备完成，不上传音频；不能判断背景音乐、说话人数或克隆相似度。</small>
      </details>}
      {rawBlob && rawUrl && !isNativeClient() && (
        <audio ref={previewAudioRef} className="voice-recorded-audio" src={rawUrl} />
      )}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
  )
}

function ClonePage({
  open,
  onOpenGallery,
  onOpenModels,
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
  const [captureBusy, setCaptureBusy] = useState(false)
  const [sampleDuration, setSampleDuration] = useState(0)
  const [consentBlob, setConsentBlob] = useState(null)
  const [success, setSuccess] = useState('')
  const [createdProfile, setCreatedProfile] = useState(null)
  const [label, setLabel] = useState('我的声音')
  const [showOptions, setShowOptions] = useState(true)
  const [localModel, setLocalModel] = useState(null)
  const [localModelsReady, setLocalModelsReady] = useState(false)

  const refreshCaps = useCallback(async () => {
    const res = await fetch(apiUrl('voice/capabilities'))
    if (res.status === 503) {
      setVoiceCapabilities(null)
      return
    }
    const nextCapabilities = await readJson(res)
    setVoiceCapabilities(nextCapabilities)
    setTtsDraft(current => {
      const currentProvider = nextCapabilities.providers?.find(item => item.id === current.provider)
      if (currentProvider?.can_enroll) return current
      const enrollProvider = nextCapabilities.providers?.find(item => item.id === 'gemini' && item.can_enroll && item.configured)
        || nextCapabilities.providers?.find(item => item.can_enroll && item.configured)
        || nextCapabilities.providers?.find(item => item.can_enroll)
      if (!enrollProvider) return current
      return {
        ...current,
        provider: enrollProvider.id,
        model: resolveCloneModel(enrollProvider.id, current.model),
      }
    })
  }, [])

  useEffect(() => {
    if (!open || !serviceReady || !isLocalClientSurface()) return undefined
    let cancelled = false
    setLocalModelsReady(false)
    readLocalModels().then(models => {
      if (cancelled) return
      setLocalModel(pickInstalledCloneModel(models))
      setLocalModelsReady(true)
    }).catch(err => {
      if (!cancelled) setError(err.message)
    })
    return () => {
      cancelled = true
    }
  }, [open, serviceReady])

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
    runtime,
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
      if (useLocalClone) {
        const transcript = localCloneNeedsTranscript(localModel)
          ? await transcribeLocalReference(sampleBlob)
          : ''
        const result = await registerRecordedLocalClone({
          label,
          dataUrl: await blobToDataUrl(sampleBlob),
          model: localModel,
          transcript,
        })
        setSampleReady(false)
        setSampleDuration(0)
        if (result.profile) {
          setCreatedProfile(result.profile)
          setSuccess(`音色已保存在本机：${result.profile.label || label}。录音不会离开这台电脑。`)
        }
        return
      }
      const sample = await blobToDataUrl(sampleBlob)
      const result = await readJson(await fetch(apiUrl('voice/clone'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: ttsDraft.provider,
          label,
          target_model: ttsDraft.model,
          sample_data_url: sample,
          ...(ttsDraft.provider === 'gemini' && consentBlob ? { consent_data_url: await blobToDataUrl(consentBlob) } : {}),
        }),
      }))
      setSampleReady(false)
      setSampleDuration(0)
      if (result.profile) {
        setCreatedProfile(result.profile)
        setSuccess(`音色已创建：${result.profile.label || label}，请到声音库试听并使用。`)
      }
      await refreshCaps().catch(() => { setError('音色已保存，但能力状态刷新失败。请勿重复提交，可稍后重新打开此页。') })
    })
  }

  const providerInfo = cloneProviderInfo(ttsDraft.provider, nativeEnvironment?.services)
  const localSurface = isLocalClientSurface()
  const cloudNeedsPublicUrl = activeProvider?.sample_transport === 'public_url_required'
  const cloudCanTakeSample = Boolean(activeProvider?.can_enroll) && !cloudNeedsPublicUrl && providerInfo.configured !== false
  const useLocalClone = localSurface && localModelsReady && !cloudCanTakeSample
  const sampleHints = useLocalClone
    ? { min_sec: 3, max_sec: 30 }
    : activeProvider?.sample_hints
  const localModelName = localModel?.name || localModel?.label || localModel?.id || ''
  const cloneSummary = useLocalClone
    ? '录音只保存在这台电脑上，用来创建本机音色。'
    : sampleHints?.min_sec && sampleHints?.max_sec
      ? `仅需 ${sampleHints.min_sec}–${sampleHints.max_sec} 秒音频即可创建逼真的音色克隆。`
      : '准备一段清晰人声，即可创建逼真的音色克隆。'
  const optionsSummary = useLocalClone
    ? (localModelName ? `本机 · ${localModelName}` : '本机')
    : `${providerInfo.label}${ttsDraft.model ? ` · ${cloneModelLabel(ttsDraft.provider, ttsDraft.model)}` : ''}`
  const modelOptions = cloneModelOptions(ttsDraft.provider, ttsDraft.model)
  const minSampleSeconds = Number(sampleHints?.min_sec || 0)
  const maxSampleSeconds = Number(sampleHints?.max_sec || Infinity)
  const sampleDurationValid = sampleDuration > 0 && sampleDuration >= minSampleSeconds && sampleDuration <= maxSampleSeconds
  const cloneBlockReason = useLocalClone
    ? (localModel ? '' : '请先安装支持参考音频的本机模型，例如 Qwen3-TTS Base。录音只保存在这台电脑上。')
    : providerInfo.configured === false
      ? '当前语音服务尚未配置，请到设置 → 账号与密钥完成配置。'
      : cloudNeedsPublicUrl
        ? '当前服务尚未配置录音传输，暂时无法提取音色。可展开选项切换服务，或导入已有音色 ID。'
        : ''
  const cloneDisabled = Boolean(cloneBlockReason) || busy || captureBusy || !label.trim() || !sampleReady || !sampleBlob || !sampleDurationValid || (useLocalClone ? !localModel : (!activeProvider?.can_enroll || (ttsDraft.provider === 'gemini' && !consentBlob)))

  return (
    <StudioPage className="voice-clone-body clone-reference-layout">
      <CollapsibleRoot className="clone-setup" open={showOptions} onOpenChange={setShowOptions}>
        <header className="clone-heading studio-tool-heading">
          <div className="clone-heading-copy">
            <h2>声音克隆</h2>
            <p className="clone-heading-summary">{cloneSummary}</p>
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
            {useLocalClone && (
              <p className="voice-field-hint" role="status">
                <Icon name="info" size={14} />{localModelName ? `使用本机模型 ${localModelName}。` : '等待本机模型。'}录音保存在本机模型目录，不会上传。
              </p>
            )}
            {!useLocalClone && providerInfo.configured === false && (
              <small className="voice-field-hint"><Icon name="info" size={14} />到设置 → 账号与密钥申请开通后再提取。</small>
            )}
            {!useLocalClone && activeProvider?.leaves_device && (
              <p className="voice-field-hint" role="status">
                <Icon name="info" size={14} />{dataBoundaryCopy(activeProvider.data_boundary).label}。配音和朗读可改用本机 Piper / 系统语音。
              </p>
            )}
            {!useLocalClone && cloudNeedsPublicUrl && (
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
      {success && <div className="studio-success clone-success" role="status">
        <div className="clone-success-copy"><strong>你的声音，准备好了</strong><p>{success}</p></div>
        {createdProfile && onOpenGallery && <Button variant="primary" onClick={onOpenGallery}>去声音库试听与使用</Button>}
      </div>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <div className="clone-workbench">
        <RecordingClipEditor
          open={open}
          disabled={busy}
          blockReason={cloneBlockReason}
          onCaptureBusy={setCaptureBusy}
          onSampleReady={(blob, duration) => {
            setSampleBlob(blob)
            setSampleReady(Boolean(blob))
            setSampleDuration(Number(duration) || 0)
            setSuccess('')
          }}
        />

        <div className="voice-clone-form voice-recorded-clone-form">
          <label className="voice-field">
            <span>名称</span>
            <input value={label} placeholder="例如：我的日常声音" disabled={busy} onChange={event => setLabel(event.target.value)} />
          </label>
          <Button
            variant="primary"
            className="voice-clone-submit"
            disabled={cloneDisabled}
            title={!sampleReady ? '请先录音或上传音频' : !sampleDurationValid ? `音频时长需为 ${minSampleSeconds}–${maxSampleSeconds} 秒` : !useLocalClone && ttsDraft.provider === 'gemini' && !consentBlob ? '请先上传同一说话人的 Consent 授权音频' : undefined}
            onClick={cloneRecordedVoice}
          >
            {pendingAction === 'clone' ? '提取中…' : !useLocalClone && cloneDisabled && ttsDraft.provider === 'gemini' && !consentBlob ? '上传授权音频后提取' : useLocalClone ? '保存到本机' : '开始提取音色'}
          </Button>
          {cloneBlockReason && <p className="voice-field-hint voice-clone-action-hint" role="status">{cloneBlockReason}{useLocalClone && onOpenModels && <button type="button" className="voice-text-btn" onClick={onOpenModels}>去安装本机模型</button>}</p>}
          {!cloneBlockReason && !sampleReady && <p className="voice-field-hint voice-clone-action-hint">先录制或上传一段清晰人声，再为它取个名字。生成后可试听并设为对话音色。</p>}
          {sampleReady && !sampleDurationValid && (
            <small className="voice-field-hint voice-clone-action-hint" role="status">
              {sampleDuration > 0 ? `参考音频需 ${minSampleSeconds}–${maxSampleSeconds} 秒，当前 ${sampleDuration.toFixed(1)} 秒。请重新录制或上传。` : '正在读取音频时长…'}
            </small>
          )}
          {!useLocalClone && ttsDraft.provider === 'gemini' && !consentBlob && (
            <small className="voice-field-hint voice-clone-action-hint" role="status">
              Gemini 需要先上传同一说话人的 Consent 授权音频，按钮会在上传后启用。
            </small>
          )}
          {!useLocalClone && !activeProvider && <small className="voice-field-hint">当前服务无法克隆，请换一个。</small>}
          {!useLocalClone && activeProvider && !activeProvider.can_enroll && (
            <small className="voice-field-hint">此服务只支持导入音色 ID。</small>
          )}
          {!useLocalClone && ttsDraft.provider === 'gemini' && (
            <label className="voice-field-hint">
              <span>Consent 音频（同一说话人朗读授权声明）</span>
              <input type="file" accept="audio/wav,audio/*" disabled={busy} onChange={event => setConsentBlob(event.target.files?.[0] || null)} />
              <small>Gemini 要求 10–30 秒参考音频，以及同一成年说话人的授权录音。</small>
            </label>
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
    </StudioPage>
  )
}

export default function VoiceStudioPanel({
  open,
  onOpenDemos,
  onOpenSettings,
  onOpenConversation,
  onStartNarration,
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
  enabledSurfaces,
  initialTranscriptionScene = 'transcribe',
}) {
  const surfaces = enabledSurfaces || readSurfaceEnabled()
  const surfaceOn = useCallback(id => surfacePluginEnabled(id, surfaces), [surfaces])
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
    if (!surfaceOn(resolved)) return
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
    if (view !== 'overview' && !surfaceOn(view)) {
      writeStoredStudioView('overview')
      setViewState('overview')
    }
  }, [view, enabledSurfaces, surfaceOn])

  useEffect(() => {
    if (open) onViewChange?.(view)
  }, [open, view, onViewChange])

  useEffect(() => {
    panelRef.current?.scrollTo?.(0, 0)
  }, [view])

  if (!open && !hasOpened) return null

  const hasConfiguredCloudService = Object.entries(nativeEnvironment?.services || {})
    .some(([key, configured]) => key.endsWith('_API_KEY') && configured === true)
  const needsCloudSetup = Boolean(
    nativeEnvironment
    && !hasConfiguredCloudService
    && !nativeGatewayReady,
  )

  return (
    <div hidden={!open} className="settings-drawer voice-studio-drawer" aria-label="语音工作室">
      <div className="settings-panel settings-panel-wide voice-studio-panel" ref={panelRef}>
        <div className="voice-studio-shell">
        <div className="voice-studio-tabs-scroller">
        <nav className="voice-studio-tabs" aria-label="语音工作室工作区" role="tablist">
          {/* Shown only when the labeled app rail hides verticals (≤860px). */}
          {STUDIO_TABS.filter(([value]) => surfaceOn(value)).map(([value, label, icon]) => (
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
        <section role="tabpanel" id="studio-panel-overview" aria-labelledby="studio-tab-overview" hidden={view !== 'overview'}><StudioOverview open={open && view === 'overview'} enabledSurfaces={surfaces} onNavigate={setView} onOpenSettings={onOpenSettings} onOpenDemos={onOpenDemos} onOpenConversation={onOpenConversation} onStartNarration={onStartNarration} onOpenLibrary={onOpenLibrary} environment={nativeEnvironment}/></section>
        <section role="tabpanel" id="studio-panel-coverage" aria-label="能力覆盖" hidden={view !== 'coverage'}><CapabilityMatrix open={open && view === 'coverage'} onBack={() => setView('overview')} /></section>
        {surfaceOn('podcast') && <section role="tabpanel" id="studio-panel-podcast" aria-labelledby="studio-tab-podcast" hidden={view !== 'podcast'}>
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
            onOpenModels={() => setView('catalogue')}
          />
        </section>}

        {surfaceOn('gallery') && <section role="tabpanel" id="studio-panel-gallery" aria-labelledby="studio-tab-gallery" hidden={view !== 'gallery'}>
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
        </section>}

        {surfaceOn('design') && <section role="tabpanel" id="studio-panel-design" aria-labelledby="studio-tab-design" hidden={view !== 'design'}><VoiceCreationWorkspace purpose="design" open={open && view === 'design'} onOpenModels={() => setView('catalogue')}><VoiceDesignPanel open={open && view === 'design'} onUseVoice={profile => { setPreferredProfile(profile); setView('launchpad') }} /></VoiceCreationWorkspace></section>}
        {surfaceOn('clone') && <section role="tabpanel" id="studio-panel-clone" aria-labelledby="studio-tab-clone" hidden={view !== 'clone'}>
          <VoiceCreationWorkspace purpose="clone" open={open && view === 'clone'} onOpenModels={() => setView('catalogue')}><ClonePage
            onOpenModels={() => setView('catalogue')}
            onOpenGallery={() => setView('gallery')}
            nativeEnvironment={nativeEnvironment}
            open={open && view === 'clone'}
            serviceReady={!needsCloudSetup}
            runtime={runtime}
            onRuntimeChange={onRuntimeChange}
            onModeSwitching={onModeSwitching}
          />
        </VoiceCreationWorkspace></section>}
        {surfaceOn('transcribe') && <section role="tabpanel" id="studio-panel-transcribe" aria-labelledby="studio-tab-transcribe" hidden={view !== 'transcribe'}>
          <MediaPanel
            open={open && view === 'transcribe'}
            initialTranscriptionScene={initialTranscriptionScene}
            form={mediaForm}
            onFormChange={applyMediaForm}
            needsCloudSetup={needsCloudSetup}
            onOpenSettings={onOpenSettings}
          />
        </section>}
        {surfaceOn('translate') && <section role="tabpanel" id="studio-panel-translate" aria-labelledby="studio-tab-translate" hidden={view !== 'translate'}><LiveTranslatePanel open={open && view === 'translate'} /></section>}
        {surfaceOn('singing') && <section role="tabpanel" id="studio-panel-singing" aria-labelledby="studio-tab-singing" hidden={view !== 'singing'}><SingingPanel open={open && view === 'singing'} onOpenSettings={onOpenSettings || (() => setView('catalogue'))} /></section>}
        {surfaceOn('catalogue') && <section role="tabpanel" id="studio-panel-catalogue" aria-labelledby="studio-tab-catalogue" hidden={view !== 'catalogue'}>
          <StudioPage className="studio-settings-page">
          <header className="studio-tool-heading studio-settings-heading"><div><h2>模型与配置</h2></div>
          <button type="button" className="catalogue-settings-link ui-structural-button" aria-label="连接设置：语音引擎与服务地址" onClick={() => onOpenSettings?.('connection')}>
            <Icon name="gear" size={16} />
            <span>
              <strong>连接设置</strong>
              
            </span>
            <span className="catalogue-settings-go" aria-hidden="true">→</span>
          </button>
          </header>
          <ModelCataloguePanel key={runtime?.gatewayInstanceId || (runtime?.ok ? 'ready' : 'offline')} showHeading={false} environment={nativeEnvironment} connect />
          </StudioPage>
        </section>}
        </div>
        </div>
      </div>
    </div>
  )
}
