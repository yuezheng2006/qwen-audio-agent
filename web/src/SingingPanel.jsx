import { useEffect, useRef, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { BarVisualizer, Waveform, WaveformPlayer } from './audio-ui/index.js'
import { Icon } from './ui/icons.jsx'
import CapabilityAtoms from './CapabilityAtoms.jsx'
import './singing-panel.css'

const running = job => ['queued', 'running', 'pending', 'processing'].includes(job?.status)
const message = value => typeof value === 'string' ? value : value?.message
const PROVIDER_APPLY_LINKS = {
  'minimax-music': {
    label: '去申请 MiniMax 密钥',
    url: 'https://platform.minimaxi.com/user-center/basic-information/interface-key',
    extraLabel: '开通 MiniMax Audio',
    extraUrl: 'https://www.minimax.io/audio',
    settingsTab: 'keys',
  },
  mureka: {
    label: '去 Mureka API 开放平台充值',
    url: 'https://platform.mureka.cn/',
    extraLabel: '计费说明（官网金币与 API 不互通）',
    extraUrl: 'https://platform.mureka.cn/docs/cn/faq.html#%E8%AE%A1%E8%B4%B9%E4%B8%8E%E4%BD%BF%E7%94%A8',
    settingsTab: 'keys',
  },
  'ace-step': {
    label: '查看 ACE-Step 部署说明',
    url: 'https://github.com/ace-step/ACE-Step',
    settingsTab: 'connection',
  },
  'yue-mlx': {
    label: '查看 YuE2 模型卡',
    url: 'https://modelscope.ai/models/m-a-p/YuE2-3B',
    settingsTab: 'connection',
  },
  'seed-vc': {
    label: '查看 Seed-VC 部署说明',
    url: 'https://github.com/Plachtaa/seed-vc',
    settingsTab: 'connection',
  },
}
const WRITER_APPLY_URL = 'https://bailian.console.aliyun.com/?tab=model#/api-key'
async function json(response) {
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(message(data.message) || message(data.error) || `请求失败（${response.status}）`)
  return data
}

export default function SingingPanel({ open, onOpenSettings }) {
  const [savedDraft] = useState(() => { try { return JSON.parse(localStorage.getItem('lingora.music-draft.v1') || '{}') || {} } catch { return {} } })
  const [title, setTitle] = useState(typeof savedDraft.title === 'string' ? savedDraft.title : '')
  const [brief, setBrief] = useState(typeof savedDraft.brief === 'string' ? savedDraft.brief : '')
  const [instrumental, setInstrumental] = useState(savedDraft.instrumental === true)
  const [projectId, setProjectId] = useState(typeof savedDraft.projectId === 'string' ? savedDraft.projectId : '')
  const [projects, setProjects] = useState([])
  const [history, setHistory] = useState([])
  const [libraryError, setLibraryError] = useState('')
  const [libraryRevision, setLibraryRevision] = useState(0)
  const [savingProject, setSavingProject] = useState(false)
  const [projectNotice, setProjectNotice] = useState('')
  const [writer, setWriter] = useState(null)
  const [writing, setWriting] = useState(false)
  const [mode, setMode] = useState(savedDraft.provider === 'seed-vc' ? 'convert' : 'generate')
  const [selectedProvider, setSelectedProvider] = useState(savedDraft.provider || null)
  const [lyrics, setLyrics] = useState(typeof savedDraft.lyrics === 'string' ? savedDraft.lyrics : '')
  const [prompt, setPrompt] = useState(typeof savedDraft.prompt === 'string' ? savedDraft.prompt : '')
  const [aceModel, setAceModel] = useState(savedDraft.model || '')
  const [duration, setDuration] = useState(savedDraft.duration || 30)
  const [source, setSource] = useState(null)
  const [reference, setReference] = useState(null)
  const [providers, setProviders] = useState(null)
  const [checkingCapabilities, setCheckingCapabilities] = useState(false)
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
    setCheckingCapabilities(true)
    fetch(apiUrl('singing/capabilities'), { signal: controller.signal, cache: 'no-store' }).then(json).then(data => {
      if (!Array.isArray(data.providers)) throw new Error('歌曲能力状态格式不正确。')
      setProviders(data.providers)
      setWriter(data.writer)
    }).catch(reason => { if (!controller.signal.aborted) { setProviders(null); setCapError(reason.message) } }).finally(() => { if (!controller.signal.aborted) setCheckingCapabilities(false) })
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
  const applyInfo = PROVIDER_APPLY_LINKS[providerId] || PROVIDER_APPLY_LINKS['minimax-music']
  const local = ['ace-step', 'seed-vc', 'yue-mlx'].includes(providerId)
  const ready = !checkingCapabilities && provider?.configured === true && (!provider.preflight || provider.preflight.ready)
  const jobActive = Boolean(busy) || running(job)
  const active = jobActive || writing || savingProject
  useEffect(() => { try { localStorage.setItem('lingora.music-draft.v1', JSON.stringify({ projectId, title, brief, prompt, lyrics, instrumental, duration, model: aceModel, provider: providerId })) } catch { /* Storage can be unavailable. */ } }, [projectId, title, brief, prompt, lyrics, instrumental, duration, providerId, aceModel])
  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    Promise.all([
      fetch(apiUrl('singing/projects'), { signal: controller.signal }).then(json),
      fetch(apiUrl(`singing/jobs${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`), { signal: controller.signal }).then(json),
    ]).then(([library, tasks]) => {
      if (controller.signal.aborted) return
      setProjects(library.projects); setHistory(tasks.jobs); setLibraryError('')
      const pending = tasks.jobs.find(running)
      if (pending) setJob(current => running(current) ? current : pending)
    }).catch(reason => { if (!controller.signal.aborted) setLibraryError(`作品库读取失败：${reason.message}`) })
    return () => controller.abort()
  }, [open, projectId, libraryRevision, job?.status])
  const saveProject = async () => {
    const data = await json(await fetch(apiUrl('singing/projects'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(projectId ? { id: projectId } : {}), title, brief, lyrics, prompt, instrumental, duration: Number(duration), model: aceModel, provider: providerId }) }))
    if (!alive.current) throw new Error('页面已关闭')
    setProjectId(data.project.id)
    setProjects(current => [data.project, ...current.filter(item => item.id !== data.project.id)])
    setProjectNotice('作品已保存到本机')
    return data.project.id
  }
  const saveCurrentProject = async () => {
    if (active) return
    setSavingProject(true); setLibraryError('')
    try { await saveProject() } catch (reason) { setLibraryError(reason.message) }
    finally { setSavingProject(false) }
  }
  const switchProject = async id => {
    if (active) return
    const target = projects.find(item => item.id === id)
    setSavingProject(true); setLibraryError('')
    try {
      if (projectId || (!id && (title || brief || lyrics || prompt))) await saveProject()
      const draft = target?.draft || {}
      setProjectId(target?.id || '')
      setTitle(draft.title || ''); setBrief(draft.brief || ''); setLyrics(draft.lyrics || ''); setPrompt(draft.prompt || '')
      setInstrumental(draft.instrumental === true); setDuration(draft.duration || 30); setSelectedProvider(draft.provider || null); setMode(draft.provider === 'seed-vc' ? 'convert' : 'generate'); setAceModel(draft.model || '')
      setJob(null); setLastCompleted(null); setProjectNotice(target ? '已打开本机作品' : '新作品'); setError('')
      setLibraryRevision(value => value + 1)
    } catch (reason) { setLibraryError(reason.message) }
    finally { setSavingProject(false) }
  }
  const reuseVersion = version => {
    if (active || version.mode !== 'generate') return
    const input = version.input || {}
    setPrompt(input.prompt || ''); setLyrics(input.instrumental ? '' : input.lyrics || '')
    setInstrumental(input.instrumental === true); setDuration(input.duration || 30); setSelectedProvider(version.provider); setAceModel(input.model || '')
    setProjectNotice('已复用此版本参数；再次生成会新增版本')
  }
  const writeDraft = async () => {
    if (active || !brief.trim()) return
    setWriting(true); setError('')
    try {
      const data = await json(await fetch(apiUrl('singing/draft'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brief, instrumental }), signal: AbortSignal.timeout(65000) }))
      if (!alive.current) return
      setTitle(data.draft.title); setPrompt(data.draft.style)
      if (!instrumental) setLyrics(data.draft.lyrics)
    } catch (reason) { if (alive.current) setError(reason.message) }
    finally { if (alive.current) setWriting(false) }
  }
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
      let body = { mode, provider: providerId, prompt: prompt.trim(), lyrics: instrumental ? '' : lyrics.trim(), instrumental, model: providerId === 'ace-step' && provider?.models?.some(item => item.id === aceModel) ? aceModel : provider?.models?.[0]?.id, ...(providerId === 'ace-step' ? { duration: Number(duration) } : {}) }
      if (mode === 'convert') {
        const upload = async file => json(await fetch(apiUrl('singing/assets'), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Media-Filename': encodeURIComponent(file.name) }, body: file, signal: controller.signal }))
        setBusy('正在上传源演唱'); const first = await upload(source)
        setBusy('正在上传参考声音'); const second = await upload(reference)
        body = { mode, provider: providerId, source_asset_id: first.asset_id, reference_asset_id: second.asset_id, semitone_shift: 0 }
      }
      if (mode === 'generate') { setBusy('正在保存作品'); body.project_id = await saveProject() }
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
    <header className="singing-heading">
      <div><h2>音乐创作</h2><p>先选定作品和引擎，再写风格与歌词。</p></div>
    </header>
    <CapabilityAtoms feature="music" />
    <section className="music-setup" aria-label="歌曲生成配置">
    <section className="music-project-toolbar" aria-label="音乐作品管理">
      <span className="music-setup-label">作品</span>
      <label className="music-project-field"><span className="ui-sr-only">我的作品</span><select aria-label="我的音乐作品" value={projectId} disabled={active} onChange={event => switchProject(event.target.value)}><option value="">未保存的新作品</option>{projects.map(project => <option value={project.id} key={project.id}>{project.draft.title || '未命名作品'}</option>)}</select></label>
      <div className="singing-actions"><button type="button" disabled={active} onClick={() => switchProject('')}>新建作品</button><button type="button" disabled={active} onClick={saveCurrentProject}>保存作品</button></div>
      <small role="status">{projectNotice || '草稿留在这台设备。保存后可从作品列表打开。'}</small>
      {libraryError && <p role="alert">{libraryError}</p>}
    </section>
    <div className="music-engine-row">
      <span className="music-setup-label">在线</span>
      <div className="singing-modes" aria-label="在线歌曲服务">{[['minimax-music', 'MiniMax Music', '按首计费'], ['mureka', 'Mureka', '按首计费']].map(([id, label, meter]) => {
        const item = providers?.find(entry => entry.id === id)
        const state = !providers ? '检测中' : item?.configured ? '密钥已填' : '未开通'
        return <button key={id} type="button" aria-label={label} title={`${meter} · ${state}`} aria-pressed={providerId === id} disabled={active} onClick={() => { setMode('generate'); setSelectedProvider(id); setError('') }}>{label}</button>
      })}</div>
      {onOpenSettings && <div className="music-setup-links"><button type="button" className="music-setup-link" onClick={() => onOpenSettings('keys')}>账号与密钥</button><button type="button" className="music-setup-link" onClick={() => onOpenSettings('connection')}>地址与区域</button></div>}
    </div>
    {!local && provider?.reason && <p className="singing-hint music-engine-note">{provider.reason}</p>}
    {providers && !provider?.configured && !provider?.reason && !capError && !local && <p className="singing-hint music-engine-note">当前在线服务尚未开通，请先申请并填写 API 密钥。</p>}
    {!local && applyInfo && <div className="music-apply-bar">
      <a className="music-apply-link" href={applyInfo.url} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{applyInfo.label}</span></a>
      {applyInfo.extraUrl && <a className="music-apply-link" href={applyInfo.extraUrl} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{applyInfo.extraLabel}</span></a>}
      {!provider?.configured && onOpenSettings && <button type="button" className="music-setup-link" onClick={() => onOpenSettings('keys')}>已获取密钥？去填写 →</button>}
    </div>}
    {capError && <p className="singing-hint" role="alert">{capError}</p>}
    <details className="singing-advanced" open={local || undefined}><summary>高级 · 本地引擎</summary><p className="singing-hint">本机引擎要自己安装并启动。这里不下载权重，也不代为启动进程。</p><div className="singing-modes">{[['ace-step', 'generate', 'ACE-Step 歌曲', '本机 HTTP'], ['yue-mlx', 'generate', 'YuE2 歌曲', 'MLX · 非商业'], ['seed-vc', 'convert', '歌声音色转换', '本地文件']].map(([id, value, label, meter]) => {
      const item = providers?.find(entry => entry.id === id)
      const state = !providers ? '检测中' : item?.available ? '可运行' : item?.configured ? '已配置' : '未配置'
      return <button key={id} type="button" aria-label={label} title={`${meter} · ${state}`} aria-pressed={providerId === id} disabled={active} onClick={() => { setMode(value); setSelectedProvider(id); setError('') }}>{label}</button>
    })}</div>
    {local && provider?.reason && <p className="singing-hint">{provider.reason}</p>}
    {providers && !provider?.configured && !provider?.reason && !capError && local && <p className="singing-hint">当前本地引擎尚未配置，请到设置填写路径。</p>}
    {local && applyInfo && <div className="music-apply-bar">
      <a className="music-apply-link" href={applyInfo.url} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{applyInfo.label}</span></a>
      {!provider?.configured && onOpenSettings && <button type="button" className="music-setup-link" onClick={() => onOpenSettings('connection')}>去配置本地路径 →</button>}
    </div>}
    {provider?.preflight && <section className="singing-preflight" aria-label="本地音乐启动前检测">
      <header><strong>{provider.preflight.ready ? '启动前检测通过' : '暂不可启动 · 请先处理以下项目'}</strong><button type="button" disabled={active || checkingCapabilities} onClick={() => setRevision(value => value + 1)}>{checkingCapabilities ? '检测中…' : '重新检测'}</button></header>
      <ul>{provider.preflight.checks.map(check => <li key={check.id} data-state={check.status}><span>{check.status === 'pass' ? '✓' : '!'}</span><div><strong>{check.label}</strong><p>{check.detail}</p>{check.action && <small>{check.action}</small>}</div></li>)}</ul>
      <p className="singing-hint">{provider.preflight.scope} 检测时间：{new Date(provider.preflight.checkedAt).toLocaleTimeString()}</p>
    </section>}
    {providerId === 'yue-mlx' && <article className="singing-local-model-card"><div className="singing-local-model-title"><strong>YuE2-3B</strong><span>48 kHz 立体声 · CC BY-NC 4.0</span></div><dl className="music-spec"><div><dt>已接入</dt><dd>MLX 8bit 歌词生成</dd></div><div><dt>未接入</dt><dd>乐谱编辑、零样本翻唱</dd></div><div><dt>用途</dt><dd>研究与非商业</dd></div></dl><a href="https://modelscope.ai/models/m-a-p/YuE2-3B" target="_blank" rel="noreferrer">查看模型卡与论文</a></article>}
    </details>
    </section>
    {mode === 'generate' && <section className="music-brief-card" aria-label="一句话写歌">
      <div className="music-brief-header">
        <input className="music-title" aria-label="作品标题" placeholder="未命名作品" value={title} maxLength={80} disabled={active} onChange={event => setTitle(event.target.value)} />
        <span className="music-writer-badge">{writer?.label || '通义千问 · Qwen Plus'}</span>
      </div>
      <textarea aria-label="创作想法" placeholder="用一句话描述这首歌，例如：一首关于夏夜海边兜风的城市流行" value={brief} maxLength={2000} disabled={active} onChange={event => setBrief(event.target.value)} />
      <div className="music-brief-footer"><div className="music-brief-meta"><small>{brief.length}/2000{!writer?.configured && ' · 请先配置百炼密钥'}</small>{!writer?.configured && <a className="music-apply-link" href={WRITER_APPLY_URL} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>去申请百炼密钥</span></a>}</div><button type="button" disabled={active || !writer?.configured || !brief.trim()} onClick={writeDraft}><Icon name="wand" size={16} /><span>{writing ? '正在写歌…' : '写歌'}</span></button></div>
    </section>}
    <div className="singing-grid">
      <form className="singing-form" onSubmit={submit}>
        <div className="singing-form-body">
          <fieldset disabled={active}>
            {mode === 'generate' ? <>
              <section className="music-field-group"><label><span className="music-field-heading"><strong>风格</strong><small>{prompt.length}/{promptLimit}</small></span><textarea aria-label="歌曲风格" value={prompt} required maxLength={promptLimit} onChange={event => setPrompt(event.target.value)} placeholder="描述想要的声音：city pop、温暖合成器、轻松节奏、女声" /></label>
              <div className="music-style-tags" aria-label="音乐风格标签">{['pop', 'city pop', 'lo-fi', 'folk', 'rock', 'electronic', 'R&B', 'jazz'].map(tag => <button key={tag} type="button" data-active={prompt.toLowerCase().includes(tag.toLowerCase()) || undefined} onClick={() => setPrompt(value => `${value}${value.trim() ? ', ' : ''}${tag}`.slice(0, promptLimit))}>{tag}</button>)}</div></section>
              <section className="music-field-group"><div className="music-lyrics-heading"><strong>歌词</strong><div><button type="button" aria-pressed={!instrumental} onClick={() => setInstrumental(false)}>填写歌词</button><button type="button" aria-pressed={instrumental} onClick={() => setInstrumental(true)}>纯音乐</button></div></div>
              {instrumental ? <p className="singing-hint">纯音乐不会发送已写歌词，切回填写歌词可继续编辑。{providerId !== 'ace-step' && ' 当前仅 ACE-Step 已接入纯音乐，请切换生成模型。'}</p> : <>
                <div className="music-sections" aria-label="插入歌词段落">{['Verse', 'Chorus', 'Bridge', 'Outro'].map(section => <button key={section} type="button" onClick={() => setLyrics(value => `${value}${value.trim() ? '\n\n' : ''}[${section}]\n`.slice(0, lyricsLimit))}>＋ {section}</button>)}</div>
                <label className="singing-lyrics"><textarea aria-label="歌曲歌词" value={lyrics} required maxLength={lyricsLimit} onChange={event => setLyrics(event.target.value)} placeholder="写下歌词，用 [Verse]、[Chorus] 等标记段落。" /><small>{lyrics.length}/{lyricsLimit}</small></label>
              </>}
              </section>
              {providerId === 'ace-step' && <label>本机已加载模型<select aria-label="ACE-Step 模型" value={provider?.models?.some(item => item.id === aceModel) ? aceModel : provider?.models?.[0]?.id || ''} onChange={event => setAceModel(event.target.value)} disabled={active}>
                {provider?.models?.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select></label>}
              {providerId === 'ace-step' && <label>歌曲时长（秒）<input aria-label="歌曲时长" type="number" min="5" max="180" required value={duration} onChange={event => setDuration(event.target.value)} /></label>}
            </> : <><label>源演唱<input aria-label="源演唱文件" type="file" accept="audio/*" onChange={event => chooseFile(event, setSource)} /><small>{source?.name || '选择含演唱的音频。'}</small></label>{source && <div className="singing-file-preview"><WaveformPlayer blob={source} open={open} label="源演唱" playLabel="试听" stopLabel="停止试听" /></div>}<label>参考声音<input aria-label="参考声音文件" type="file" accept="audio/*" onChange={event => chooseFile(event, setReference)} /><small>{reference?.name || '选择你有权使用的参考声音。'}</small></label>{reference && <div className="singing-file-preview"><WaveformPlayer blob={reference} open={open} label="参考声音" playLabel="试听" stopLabel="停止试听" /></div>}</>}
          </fieldset>
        </div>
        <div className="singing-form-footer">
          <p className="singing-hint">仅点击开始后上传或生成，不会更改你的默认对话音色。生成版本和结果保存在本机，重启后可从历史版本打开。</p>
          <button className="singing-submit ui-button--primary" type="submit" disabled={active || !ready || (mode === 'generate' && instrumental && providerId !== 'ace-step') || (mode === 'convert' && (!source || !reference))}>{busy || (running(job) ? '任务处理中…' : mode === 'generate' ? '开始创作歌曲' : '开始转换歌声')}</button>
        </div>
      </form>
      <section className="singing-result" aria-label="歌曲任务结果"><div className="singing-result-header"><h3>任务与结果</h3>{resultJob?.provider && <span className="music-provider-pill">结果来源：{({'minimax-music':'MiniMax Music',mureka:'Mureka','ace-step':'ACE-Step','yue-mlx':'YuE2','seed-vc':'Seed-VC'}[resultJob.provider]) || resultJob.provider}</span>}</div>
        {!job && !jobActive && !lastCompleted && <div className="singing-empty-stage"><Waveform height={32} barWidth={3} barGap={3} label="待生成音轨波形" /><p className="singing-hint">生成结果将在这里展示，可试听并下载。</p></div>}
        {jobActive && <div className="singing-live-stage"><div className="singing-live-header"><p role="status">{busy || (job?.status === 'queued' ? '排队中' : '正在处理歌曲')}</p><BarVisualizer processing barCount={18} className="audio-bar-visualizer singing-live-bars" /></div><progress aria-label="歌曲任务进度" {...(Number.isFinite(job?.progress) ? { value: job.progress, max: 100 } : {})} /><div className="singing-actions"><button type="button" disabled={busy === '正在取消'} onClick={cancel}>取消任务</button></div>{(job?.mode || mode) === 'generate' && <p className="singing-hint">取消会停止等待；不保证停止服务端生成或计费。</p>}</div>}
        {job?.status === 'cancelled' && <p role="status" className="singing-status-banner">任务已取消。草稿保留，可重新提交。</p>}
        {job?.status === 'failed' && <div className="singing-failure-box"><p role="alert">{message(job.error) || '歌曲处理失败，请检查引擎后重新提交。'}</p><div className="music-apply-bar">{(PROVIDER_APPLY_LINKS[job.provider] || applyInfo)?.url && <a className="music-apply-link" href={(PROVIDER_APPLY_LINKS[job.provider] || applyInfo).url} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{(PROVIDER_APPLY_LINKS[job.provider] || applyInfo).label}</span></a>}{(PROVIDER_APPLY_LINKS[job.provider] || applyInfo)?.extraUrl && <a className="music-apply-link" href={(PROVIDER_APPLY_LINKS[job.provider] || applyInfo).extraUrl} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{(PROVIDER_APPLY_LINKS[job.provider] || applyInfo).extraLabel}</span></a>}{job.provider === 'minimax-music' && <a className="music-apply-link" href={PROVIDER_APPLY_LINKS.mureka.url} target="_blank" rel="noreferrer"><Icon name="arrowSquareOut" size={14} /><span>{PROVIDER_APPLY_LINKS.mureka.label}</span></a>}{onOpenSettings && <button type="button" className="music-setup-link" onClick={() => onOpenSettings((PROVIDER_APPLY_LINKS[job.provider] || applyInfo)?.settingsTab || 'keys')}>去设置填写密钥 →</button>}</div></div>}
        {outputs.length > 0 && <div className="singing-tracks"><p role="status" className="singing-status-banner">{resultJob?.id === job?.id && job?.status === 'completed' ? '歌曲已完成' : '上次已完成的歌曲（保留供试听与下载）'}</p>{outputs.map((output, index) => <section className="singing-track" key={output.output_url || index}><div className="singing-track-head"><h4>{output.title || (outputs.length > 1 ? `歌曲 ${index + 1}` : (resultJob?.input?.title || title || '完成音轨'))}</h4><span className="singing-track-ext">{(output.ext || 'wav').toUpperCase()}</span></div>{outputSource(output) ? <WaveformPlayer src={outputSource(output)} open={open} label={outputs.length > 1 ? `歌曲 ${index + 1}` : '歌曲结果'} playLabel="试听" stopLabel="停止试听" /> : <p role="alert">歌曲结果地址无效，请重新查询任务。</p>}<div className="singing-actions"><button type="button" onClick={() => download(output, index)}><Icon name="download" size={16} /><span>{outputs.length > 1 ? `下载歌曲 ${index + 1}` : '下载歌曲'}</span></button></div></section>)}</div>}
        {error && <p role="alert">{error}</p>}
        {error && job?.id && <button type="button" onClick={() => setRevision(value => value + 1)}>重试查询任务</button>}
        <details className="music-version-list" open><summary><span>历史版本</span><span className="music-version-count">{history.length}</span></summary>
          {!history.length && <p className="singing-hint">每次生成都会留下独立版本，保留当时的参数和结果。</p>}
          {history.map(version => <article key={version.id} data-status={version.status}><div className="music-version-meta"><strong>{version.input?.title || '未命名作品'}</strong><span className="music-version-badge" data-status={version.status}>{({ completed: '已完成', failed: '失败 / 中断', cancelled: '已取消', running: '生成中', queued: '排队中' })[version.status] || version.status}</span><small>{new Date(version.createdAt).toLocaleString()}</small></div><div className="singing-actions"><button type="button" disabled={active} onClick={() => { setJob(version); if (version.status === 'completed') setLastCompleted(version) }}>查看结果</button>{version.mode === 'generate' && <button type="button" disabled={active} onClick={() => reuseVersion(version)}>复用参数</button>}</div></article>)}
        </details></section>
    </div>
  </section>
}
