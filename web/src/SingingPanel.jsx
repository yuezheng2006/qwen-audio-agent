import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import NativeSamplePreview from './NativeSamplePreview.jsx'
import './singing-panel.css'

const running = job => ['queued', 'running', 'pending', 'processing'].includes(job?.status)
const message = value => typeof value === 'string' ? value : value?.message
async function json(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(message(data.message) || message(data.error) || `请求失败（${response.status}）`)
  return data
}

export default function SingingPanel({ open, onOpenSettings }) {
  const [mode, setMode] = useState('generate')
  const [selectedProvider, setSelectedProvider] = useState(null)
  const [lyrics, setLyrics] = useState('')
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState(30)
  const [source, setSource] = useState(null)
  const [reference, setReference] = useState(null)
  const [providers, setProviders] = useState(null)
  const [capError, setCapError] = useState('')
  const [revision, setRevision] = useState(0)
  const [job, setJob] = useState(null)
  const [lastCompleted, setLastCompleted] = useState(null)
  const pollEpoch = useRef(0)
  useEffect(() => { if (job?.status === 'completed') setLastCompleted(job) }, [job])
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const request = useRef(null)
  const generation = useRef(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; request.current?.abort() } }, [])
  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    setCapError('')
    fetch(apiUrl('singing/capabilities'), { signal: controller.signal, cache: 'no-store' }).then(json).then(data => {
      if (!Array.isArray(data.providers)) throw new Error('歌曲能力状态格式不正确。')
      setProviders(data.providers)
    }).catch(reason => { if (!controller.signal.aborted) { setProviders(null); setCapError(reason.message) } })
    return () => controller.abort()
  }, [open, revision])
  useEffect(() => {
    if (!['queued', 'running', 'pending', 'processing'].includes(job?.status)) return undefined
    let disposed = false
    const epoch = pollEpoch.current
    const controller = new AbortController()
    let timer
    const poll = async () => {
      try {
        const data = await json(await fetch(apiUrl(`singing/jobs/${encodeURIComponent(job.id)}`), { signal: controller.signal, cache: 'no-store' }))
        if (!disposed && pollEpoch.current === epoch) { setJob(data.job); setError('') }
      } catch (reason) { if (!disposed && pollEpoch.current === epoch) setError(`任务状态读取失败：${reason.message}`) }
      if (!disposed) timer = setTimeout(poll, 1200)
    }
    timer = setTimeout(poll, 800)
    return () => { disposed = true; controller.abort(); clearTimeout(timer) }
  }, [job?.id, job?.status, revision])
  const online = providers?.filter(item => ['minimax-music', 'mureka'].includes(item.id)) || []
  const providerId = selectedProvider || online.find(item => item.configured)?.id || online[0]?.id || 'minimax-music'
  const provider = providers?.find(item => item.id === providerId)
  const local = ['ace-step', 'seed-vc'].includes(providerId)
  const ready = provider?.configured === true
  const active = Boolean(busy) || running(job)
  const lyricsLimit = providerId === 'minimax-music' ? 3500 : providerId === 'mureka' ? 5000 : 10000
  const promptLimit = providerId === 'mureka' ? 1024 : 2000
  const chooseFile = (event, setter) => {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file) return
    if (!/\.(wav|mp3|m4a|flac|ogg)$/i.test(file.name) || !file.size || file.size > 64 * 1024 * 1024) { setError('请选择非空、最大 64 MB 的音频文件（WAV、MP3、M4A、FLAC 或 OGG）。'); return }
    setter(file); setError('')
  }
  const submit = async event => {
    event.preventDefault()
    if (active || !ready) return
    if (mode === 'generate' && (lyrics.length > lyricsLimit || prompt.length > promptLimit)) { setError(`当前服务最多支持 ${lyricsLimit} 字歌词与 ${promptLimit} 字风格描述，请缩短后提交。`); return }
    const epoch = ++generation.current
    const controller = new AbortController(); request.current = controller
    setBusy('正在提交'); setError(''); setJob(null)
    try {
      let body = { mode, provider: providerId, prompt: prompt.trim(), lyrics: lyrics.trim(), ...(providerId === 'ace-step' ? { duration: Number(duration) } : {}) }
      if (mode === 'convert') {
        const upload = async file => json(await fetch(apiUrl('singing/assets'), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Media-Filename': encodeURIComponent(file.name) }, body: file, signal: controller.signal }))
        setBusy('正在上传源演唱'); const first = await upload(source)
        setBusy('正在上传参考声音'); const second = await upload(reference)
        body = { mode, provider: providerId, source_asset_id: first.asset_id, reference_asset_id: second.asset_id, semitone_shift: 0 }
      }
      setBusy('正在创建任务')
      const data = await json(await fetch(apiUrl('singing/jobs'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal }))
      if (!data.job?.id || !data.job.status) throw new Error('服务未返回有效歌曲任务，请检查服务任务列表后再试。')
      if (alive.current && epoch === generation.current) setJob(data.job)
    } catch (reason) { if (alive.current && epoch === generation.current) setError(controller.signal.aborted ? '已停止提交等待；若任务已创建，服务端可能仍在处理。' : reason.message) }
    finally { if (alive.current && epoch === generation.current) { setBusy(''); request.current = null } }
  }
  const cancel = async () => {
    if (busy && !job) { request.current?.abort(); return }
    setBusy('正在取消'); setError('')
    try {
      const data = await json(await fetch(apiUrl(`singing/jobs/${encodeURIComponent(job.id)}/cancel`), { method: 'POST' }))
      if (!data.job?.status) throw new Error('取消结果尚未确认，请重新检查任务状态。')
      pollEpoch.current += 1
      setJob(data.job)
    } catch (reason) { setError(reason.message) }
    finally { setBusy('') }
  }
  const resultJob = job?.status === 'completed' ? job : lastCompleted
  const outputs = resultJob ? (Array.isArray(resultJob.outputs) && resultJob.outputs.length ? resultJob.outputs : [{ output_url: resultJob.output_url || `/api/singing/jobs/${encodeURIComponent(resultJob.id)}/output`, ext: resultJob.ext || 'wav' }]) : []
  const outputSource = output => {
    const path = output.output_url || ''
    return Boolean(resultJob?.id) && path.startsWith(`/api/singing/jobs/${encodeURIComponent(resultJob.id)}/output`) && !path.includes('..') ? path : null
  }
  const download = async (output, index) => {
    setError('')
    try {
      const source = outputSource(output)
      if (!source) throw new Error('歌曲结果地址无效，请重新查询任务。')
      const response = await fetch(`${source}${source.includes('?') ? '&' : '?'}download=1`)
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('歌曲文件读取失败，请重试。')
      const blob = await response.blob()
      if (!blob.size) throw new Error('歌曲文件为空。')
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a')
      anchor.href = url; anchor.download = `歌曲-${resultJob.id}${outputs.length > 1 ? `-${index + 1}` : ''}.${/^(wav|mp3|flac|m4a|ogg)$/i.test(output.ext) ? output.ext : 'wav'}`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) { setError(reason.message) }
  }
  if (!open) return null
  return <section className="singing-panel" aria-label="歌曲工作室">
    <header className="singing-heading"><div><h2>歌曲工作室</h2><p>从歌词创作歌曲，或为已有演唱转换音色。</p></div>{onOpenSettings && <button type="button" onClick={onOpenSettings}>服务配置</button>}</header>
    <div className="singing-modes" aria-label="在线歌曲服务">{[['minimax-music', 'MiniMax Music'], ['mureka', 'Mureka']].map(([id, label]) => <button key={id} type="button" aria-pressed={providerId === id} disabled={active} onClick={() => { setMode('generate'); setSelectedProvider(id); setError('') }}>{label}</button>)}</div>
    <details className="singing-advanced"><summary>高级 · 本地引擎</summary><p className="singing-hint">本地引擎需自行准备，此处不会安装或启动模型。</p><div className="singing-modes">{[['ace-step', 'generate', '原创歌曲'], ['seed-vc', 'convert', '歌声音色转换']].map(([id, value, label]) => <button key={id} type="button" aria-pressed={providerId === id} disabled={active} onClick={() => { setMode(value); setSelectedProvider(id); setError('') }}>{label}</button>)}</div><article className="singing-local-model-card"><div className="singing-local-model-title"><strong>YuE2-3B · 乐谱歌曲</strong><span>本地候选 · 约 24GB GPU</span></div><p>输入歌词和可编辑 ABC 乐谱，生成 48kHz 立体声歌曲；支持旋律、和弦、风格与歌词编辑，也可做零样本翻唱。</p><small>当前仅登记在模型库，尚未接入一键生成。权重 CC BY-NC 4.0，仅研究与非商业用途。</small><a href="https://modelscope.ai/models/m-a-p/YuE2-3B" target="_blank" rel="noreferrer">查看模型卡与论文</a></article></details>
    <div className="singing-capability">{capError ? <span role="alert">{capError}</span> : !providers ? '正在检查歌曲能力…' : <><span>{ready ? `${provider.label || ({'minimax-music':'MiniMax Music',mureka:'Mureka'}[provider.id]) || provider.id} · 已配置，提交时检查服务状态。` : local ? '当前本地引擎尚未配置，请先在服务配置中填写引擎路径或地址。' : '当前在线服务尚未配置，请先在服务配置中填写对应 API 密钥。'}</span>{provider?.reason && <p className="singing-hint">{provider.reason}</p>}</>} <button type="button" onClick={() => setRevision(value => value + 1)}>重新检查</button></div>
    <div className="singing-grid"><form className="singing-form" onSubmit={submit}><fieldset disabled={active}>
      {mode === 'generate' ? <><label>歌词<textarea aria-label="歌曲歌词" value={lyrics} required maxLength={providerId === 'minimax-music' ? 3500 : providerId === 'mureka' ? 5000 : 10000} onChange={event => setLyrics(event.target.value)} placeholder={local ? '写下主歌与副歌；纯伴奏请填 [inst]。' : '写下主歌与副歌，按段落组织歌词。'} /></label><label>风格描述<input aria-label="歌曲风格" value={prompt} required maxLength={providerId === 'mureka' ? 1024 : 2000} onChange={event => setPrompt(event.target.value)} placeholder="例如：中文民谣、温暖男声、木吉他、舒缓节奏" /></label>{local && <label>歌曲时长（秒）<input aria-label="歌曲时长" type="number" min="5" max="180" required value={duration} onChange={event => setDuration(event.target.value)} /></label>}</> : <><label>源演唱<input aria-label="源演唱文件" type="file" accept="audio/*" onChange={event => chooseFile(event, setSource)} /><small>{source?.name || '选择含演唱的音频。'}</small></label>{source && <div className="singing-file-preview"><NativeSamplePreview blob={source} open={open} label="源演唱" /></div>}<label>参考声音<input aria-label="参考声音文件" type="file" accept="audio/*" onChange={event => chooseFile(event, setReference)} /><small>{reference?.name || '选择你有权使用的参考声音。'}</small></label>{reference && <div className="singing-file-preview"><NativeSamplePreview blob={reference} open={open} label="参考声音" /></div>}</>}
    </fieldset><p className="singing-hint">仅点击开始后上传或生成，不会更改你的默认对话音色。任务仅在本次服务运行期间保留，完成后请及时下载。</p><button className="singing-submit ui-button--primary" type="submit" disabled={active || !ready || (mode === 'convert' && (!source || !reference))}>{busy || (running(job) ? '任务处理中…' : mode === 'generate' ? '开始创作歌曲' : '开始转换歌声')}</button></form>
    <section className="singing-result" aria-label="歌曲任务结果"><h3>任务与结果</h3>{resultJob?.provider && <p className="singing-hint">结果来源：{({'minimax-music':'MiniMax Music',mureka:'Mureka','ace-step':'ACE-Step','seed-vc':'Seed-VC'}[resultJob.provider]) || resultJob.provider}</p>}{!job && !busy && !lastCompleted && <p className="singing-hint">生成结果将在这里展示，可试听并下载。</p>}{active && <><p role="status">{busy || (job?.status === 'queued' ? '排队中' : '正在处理歌曲')}</p><progress aria-label="歌曲任务进度" {...(Number.isFinite(job?.progress) ? { value: job.progress, max: 100 } : {})} /><div className="singing-actions"><button type="button" disabled={busy === '正在取消'} onClick={cancel}>取消任务</button></div>{(job?.mode || mode) === 'generate' && <p className="singing-hint">取消会停止等待；不保证停止服务端生成或计费。</p>}</>}{job?.status === 'cancelled' && <p role="status">任务已取消。草稿保留，可重新提交。</p>}{job?.status === 'failed' && <p role="alert">{message(job.error) || '歌曲处理失败，请检查引擎后重新提交。'}</p>}{outputs.length > 0 && <><p role="status">{resultJob?.id === job?.id && job?.status === 'completed' ? '歌曲已完成' : '上次已完成的歌曲（保留供试听与下载）'}</p>{outputs.map((output, index) => <section className="singing-track" key={output.output_url || index}>{outputs.length > 1 && <h4>{output.title || `歌曲 ${index + 1}`}</h4>}{outputSource(output) ? <NativeSamplePreview src={outputSource(output)} open={open} label={outputs.length > 1 ? `歌曲 ${index + 1}` : '歌曲结果'} /> : <p role="alert">歌曲结果地址无效，请重新查询任务。</p>}<div className="singing-actions"><button type="button" onClick={() => download(output, index)}>{outputs.length > 1 ? `下载歌曲 ${index + 1}` : '下载歌曲'}</button></div></section>)}</>}{error && <p role="alert">{error}</p>}{error && job?.id && <button type="button" onClick={() => setRevision(value => value + 1)}>重试查询任务</button>}</section></div>
  </section>
}
