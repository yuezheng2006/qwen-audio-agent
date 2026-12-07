import { useEffect, useRef, useState } from 'react'
import { friendlyVoiceName, recommendedVoiceProfiles } from './voice-gallery.js'
import { apiUrl } from './app-paths.js'
import { nativeGatewayOrigin } from './desktop-bridge.js'
import { dataBoundaryCopy } from './clone-provider-labels.js'

const PHASE_LABELS = {
  inspect: '检查媒体',
  extract_audio: '提取音频',
  transcribe_aligned: '转写并对齐',
  translate: '翻译字幕',
  synthesize_segments: '生成配音',
  fit_timing: '适配时间轴',
  remux: '合成视频',
}

const DUB_ENGINES = [
  { value: 'macos-say', label: '本机系统语音', boundary: 'local' },
  { value: 'piper', label: 'Piper（本地）', boundary: 'local' },
  { value: 'voicebox', label: 'VoiceBox（本地）', boundary: 'local' },
  { value: 'dashscope', label: '通义语音（云端）', boundary: 'remote-explicit' },
]

function readJson(response) {
  return response.json().catch(() => ({})).then(payload => {
    if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
    return payload
  })
}

export default function MediaWorkspacePanel({ open }) {
  const [profiles, setProfiles] = useState([])
  const [file, setFile] = useState(null)
  const [sourceLanguage, setSourceLanguage] = useState('auto')
  const [targetLanguage, setTargetLanguage] = useState('zh-CN')
  const [ttsProvider, setTtsProvider] = useState('piper')
  const [voiceProfileId, setVoiceProfileId] = useState('system-default')
  const [job, setJob] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [output, setOutput] = useState(null)
  const [outputLoading, setOutputLoading] = useState(false)
  const epoch = useRef(0)
  const outputHref = useRef('')
  const submittedName = useRef('')
  useEffect(() => () => { if (outputHref.current) URL.revokeObjectURL(outputHref.current) }, [])
  const [outputAttempt, setOutputAttempt] = useState(0)
  const [segmentEdits, setSegmentEdits] = useState({})
  const compatibleProfiles = profiles.filter(profile => profile.provider === ttsProvider)
  const selectedVoiceId = ['macos-say', 'piper'].includes(ttsProvider) ? 'system-default' : compatibleProfiles.some(profile => profile.id === voiceProfileId) ? voiceProfileId : compatibleProfiles[0]?.id || ''
  const taskActive = busy || ['queued', 'running'].includes(job?.status)

  useEffect(() => {
    if (!open) return
    fetch(apiUrl('voice/profiles'), { cache: 'no-store' })
      .then(readJson)
      .then(payload => {
        const items = recommendedVoiceProfiles(payload.profiles || [])
        setProfiles(items)
        setVoiceProfileId(current => current || items[0]?.id || '')
      })
      .catch(err => setError(err.message))
  }, [open])

  useEffect(() => {
    if (!job?.id || !['queued', 'running'].includes(job.status)) return undefined
    let cancelled = false
    const requestEpoch = epoch.current
    let pending = false
    const timer = setInterval(async () => {
      if (pending) return
      pending = true
      try {
        const payload = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(job.id)}`), { cache: 'no-store' }))
        if (!cancelled && epoch.current === requestEpoch) { setJob(payload.job); setError('') }
      } catch (err) { if (!cancelled && epoch.current === requestEpoch) setError(err.message) }
      finally { pending = false }
    }, 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [job?.id, job?.status])

  useEffect(() => {
    if (!open || job?.status !== 'completed') return undefined
    const controller = new AbortController()
    let href
    setOutputLoading(true)
    fetch(apiUrl(`media/jobs/${encodeURIComponent(job.id)}/output`), { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(`无法获取配音结果（${response.status}），请重试。`)
        const blob = await response.blob()
        if (controller.signal.aborted) return
        if (!blob.size) throw new Error('配音结果为空，请重新生成。')
        href = URL.createObjectURL(blob)
        if (outputHref.current) URL.revokeObjectURL(outputHref.current)
        outputHref.current = href
        setOutput({ jobId: job.id, filename: submittedName.current, href, playback: nativeGatewayOrigin() ? `${nativeGatewayOrigin()}${apiUrl(`media/jobs/${encodeURIComponent(job.id)}/output`)}` : href, video: blob.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi)$/i.test(submittedName.current || '') })
        setError('')
      })
      .catch(err => { if (!controller.signal.aborted) setError(err.message) })
      .finally(() => { if (!controller.signal.aborted) setOutputLoading(false) })
    return () => { controller.abort(); setOutputLoading(false) }
  }, [open, job?.id, job?.status, outputAttempt])

  const cancel = async () => {
    if (!job?.id || busy) return
    setBusy(true); setError('')
    try { const result = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(job.id)}/cancel`), { method: 'POST', signal: AbortSignal.timeout(15000) })); if (!result.job?.id || !result.job.status) throw new Error('服务没有返回有效取消状态'); epoch.current += 1; setJob(result.job) }
    catch (reason) { setError(`取消尚未确认：${reason.message}`) }
    finally { setBusy(false) }
  }

  const regenerate = async item => {
    if (taskActive || !job?.id) return
    setBusy(true); setError('')
    try {
      const result = await readJson(await fetch(apiUrl(`media/jobs/${encodeURIComponent(job.id)}/segments/${encodeURIComponent(item.segmentId)}/regenerate`), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: segmentEdits[`${job.id}:${item.segmentId}`] ?? item.text }),
        signal: AbortSignal.timeout(45000),
      }))
      if (!result.job?.id || !result.job.status) throw new Error('服务没有返回有效配音任务。')
      epoch.current += 1
      setJob(result.job)
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }

  if (!open) return null

  const submit = async event => {
    event.preventDefault()
    if (!file || !selectedVoiceId || taskActive) return
    setBusy(true)
    setError('')
    try {
      const upload = await readJson(await fetch(apiUrl('media/assets'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Media-Filename': encodeURIComponent(file.name),
        },
        body: file,
        signal: AbortSignal.timeout(120000),
      }))
      const result = await readJson(await fetch(apiUrl('media/jobs'), {
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_ref: upload.source_ref,
          target_language: targetLanguage,
          source_language: sourceLanguage,
          voice_profile_id: selectedVoiceId,
          synthesis_options: {
            ttsProvider,

          },
        }),
      }))
      if (!result.job?.id || !result.job.status) throw new Error('服务没有返回有效配音任务，请检查服务后重试。')
      submittedName.current = file.name
      setJob(result.job)
    } catch (err) {
      setError(err.name === 'TimeoutError' ? '提交等待超时；若任务已经创建，服务端可能仍在处理，请检查服务后再提交。上次结果仍保留。' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="voice-studio-body media-workspace-body">
      <div className="media-workspace-intro">
        <p>导入一段视频，选择目标语言和声音，系统会按时间轴完成转写、翻译与配音。</p>
      </div>
      <form className="media-job-form" onSubmit={submit}>
        <fieldset disabled={taskActive} className="media-job-fields-group">
        <label className="media-dropzone">
          <input type="file" aria-label="选择配音媒体" accept=".mp4,.mov,.mkv,.webm,.avi,.mp3,.wav,.m4a,.ogg" onChange={event => {
            const next = event.target.files?.[0]
            event.target.value = ''
            if (!next) return
            if (!/\.(mp4|mov|mkv|webm|avi|mp3|wav|m4a|ogg)$/i.test(next.name)) { setError('请选择支持的视频或音频格式。'); return }
            if (!next.size || next.size > 256 * 1024 * 1024) { setError('请选择非空且不超过 256 MB 的媒体文件。'); return }
            setFile(next); setJob(null); setError('')
          }} />
          <span>{file ? file.name : '选择视频或音频文件'}</span>
          <small>支持 MP4、MOV、MKV、WebM、AVI、MP3、WAV、M4A、OGG，最大 256 MB。{dataBoundaryCopy(DUB_ENGINES.find(item => item.value === ttsProvider)?.boundary).label}。</small>
        </label>
        <div className="media-job-fields">
          <label className="voice-field"><span>原始语言</span>
            <select value={sourceLanguage} onChange={event => setSourceLanguage(event.target.value)}>
              <option value="auto">自动识别</option><option value="zh-CN">中文</option><option value="en">英语</option><option value="ja">日语</option>
            </select>
          </label>
          <label className="voice-field"><span>目标语言</span>
            <select value={targetLanguage} onChange={event => setTargetLanguage(event.target.value)}>
              <option value="zh-CN">中文</option><option value="en">英语</option><option value="ja">日语</option>
            </select>
          </label>
          <label className="voice-field"><span>配音声音</span>
            <select value={selectedVoiceId} onChange={event => setVoiceProfileId(event.target.value)}>
              {ttsProvider === 'piper' && <option value="system-default">Piper 中文男性音色（本地）</option>}
              {!['macos-say', 'piper'].includes(ttsProvider) && !compatibleProfiles.length && <option value="">暂无匹配音色</option>}
              {compatibleProfiles.map(profile => <option key={profile.id} value={profile.id}>{friendlyVoiceName(profile)}</option>)}
            </select>
          </label>
          <label className="voice-field"><span>配音引擎</span>
            <select value={ttsProvider} onChange={event => setTtsProvider(event.target.value)}>
              {DUB_ENGINES.map(engine => (
                <option key={engine.value} value={engine.value}>{engine.label}</option>
              ))}
            </select>
          </label>
        </div>
        </fieldset>
        <p className="studio-form-hint">{dataBoundaryCopy(DUB_ENGINES.find(item => item.value === ttsProvider)?.boundary).label}。选择引擎不代表已配置可用，识别、翻译与合成以实际运行结果为准。</p>
        {!selectedVoiceId && <p className="studio-form-hint">暂无可用音色，请先到「声音库」确认音色，或到「克隆」创建。</p>}
        <button className="voice-primary-btn" type="submit" disabled={taskActive || !file || !selectedVoiceId}>
          {busy ? '准备任务…' : taskActive ? '配音进行中…' : '开始配音'}
        </button>
      </form>
      {error && <p className="settings-error" role="alert">{error}</p>}
      {job?.id && ['queued', 'running'].includes(job.status) && <button type="button" disabled={busy} onClick={cancel}>取消配音任务</button>}
      {job && <section className="media-job-progress" aria-live="polite">
        <div className="media-job-progress-head"><strong>{job.status === 'completed' ? '配音完成' : job.status === 'failed' ? '配音失败' : job.status === 'cancelled' ? '配音已取消' : '正在处理'}</strong><span>{job.currentPhase ? PHASE_LABELS[job.currentPhase] || job.currentPhase : ({ queued: '排队中', running: '处理中', completed: '已完成', failed: '失败', cancelled: '已取消' }[job.status] || '等待更新')}</span></div>
        {job.status === 'failed' && <p className="settings-error" role="alert">{typeof job.error === 'string' ? job.error : job.error?.message || '配音任务失败，请检查服务配置后重试。'}</p>}
        <div className="media-phase-list">
          {(job.phases || []).map(phase => <div key={phase.name} className={`media-phase ${phase.status}`}><i />{PHASE_LABELS[phase.name] || phase.name}<span>{phase.status === 'completed' ? '完成' : phase.status === 'running' ? '进行中' : phase.status === 'failed' ? '失败' : '等待'}</span></div>)}
        </div>
        {job.quality?.length > 0 && <details open={job.status === 'failed'}>
          <summary>片段质量（{job.quality.length}）</summary>
          <p>语速调整限制为 0.85–1.25 倍；较短语音保留尾部静音，超长语音停止输出以避免截断。</p>
          <ol>{job.quality.map((item, index) => <li key={item.segmentId || index}>
            <strong>{(item.startMs / 1000).toFixed(1)}–{(item.endMs / 1000).toFixed(1)} 秒</strong>
            <p>{item.text}</p>
            {job.review && ['completed', 'failed'].includes(job.status) && <div>
              <label>修改此片段译文<textarea maxLength={5000} disabled={taskActive}
                value={segmentEdits[`${job.id}:${item.segmentId}`] ?? item.text ?? ''}
                onChange={event => setSegmentEdits(current => ({ ...current, [`${job.id}:${item.segmentId}`]: event.target.value }))} /></label>
              <button type="button" disabled={taskActive || !(segmentEdits[`${job.id}:${item.segmentId}`] ?? item.text ?? '').trim()} onClick={() => regenerate(item)}>仅重新生成此片段并合成</button>
            </div>}
            <p>{({ overflow: '超出可用时长，请精简译文', padded: '已补尾部静音', ok: '时长适配完成', failed: '时长处理失败' }[item.status] || '已检查')}
              {item.refinement === 'selected' ? ' · 已采用精简译文' : item.refinement === 'failed' ? ' · 自动精简未成功' : ''}
              {` · 生成 ${(item.audioDurationMs / 1000).toFixed(2)} 秒 / 目标 ${(item.targetDurationMs / 1000).toFixed(2)} 秒`}</p>
          </li>)}</ol>
          <p>时长适配不代表翻译准确，仍需试听核对。</p>
        </details>}
        {outputLoading && <p role="status">正在读取配音结果，请稍候…</p>}
        {job.status === 'completed' && output?.jobId !== job.id && !outputLoading && <button type="button" className="studio-quiet-button" onClick={() => setOutputAttempt(value => value + 1)}>重新获取配音结果</button>}
      </section>}
        {output && <div className="media-output-preview">
          <p>{job?.id === output.jobId && job?.status === 'completed' ? '本次配音结果' : '上次已完成的配音结果'}{output.filename ? ` · ${output.filename}` : ''}</p>
          {output.video
            ? <video controls src={output.playback} onError={() => setError('无法播放此格式，仍可下载结果使用本机播放器打开。')} />
            : <audio controls src={output.playback} onError={() => setError('无法播放此格式，仍可下载结果使用本机播放器打开。')} />}
          <a href={output.href} download={`配音结果.${output.video ? 'mp4' : 'wav'}`} >下载配音结果</a>
        </div>}
    </div>
  )
}
