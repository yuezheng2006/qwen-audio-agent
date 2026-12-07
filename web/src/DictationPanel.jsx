import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Copy, Upload, CheckCircle2 } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import { acquireMicrophoneStream } from './audio-devices.js'
import { selectRecorderMimeType, formatRecordingTime } from './voice-recorder.js'
import { DEFAULT_DICTATION_TERMS, parseDictationTerms } from '../../shared/dictation-terms.mjs'
import './dictation-panel.css'

const STORAGE = 'lingora.dictation.preferences.v1'
const HISTORY_STORAGE = 'lingora.dictation.history.v1'
const HISTORY_LIMIT = 30
function preferences() {
  try { const value = JSON.parse(localStorage.getItem(STORAGE) || '{}'); return { glossary: typeof value.glossary === 'string' ? value.glossary : DEFAULT_DICTATION_TERMS, instruction: typeof value.instruction === 'string' ? value.instruction : '' } } catch { return { glossary: DEFAULT_DICTATION_TERMS, instruction: '' } }
}
function readHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_STORAGE) || '[]')
    return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && typeof item.text === 'string').slice(0, HISTORY_LIMIT).map(item => ({
      id: item.id,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      text: item.text,
      raw: typeof item.raw === 'string' ? item.raw : '',
      mode: ['raw', 'terms', 'polish'].includes(item.mode) ? item.mode : 'terms',
      totalMs: Number(item.totalMs) || 0,
      polished: Boolean(item.polished),
      changes: Array.isArray(item.changes) ? item.changes : [],
      warning: typeof item.warning === 'string' ? item.warning : '',
    })) : []
  } catch { return [] }
}
function saveHistory(items) {
  try { localStorage.setItem(HISTORY_STORAGE, JSON.stringify(items)); return true } catch { return false }
}
async function json(response) {
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || '请求失败，请重试')
  return result
}

export default function DictationPanel({ open }) {
  const [saved] = useState(preferences)
  const [glossary, setGlossary] = useState(saved.glossary)
  const [instruction, setInstruction] = useState(saved.instruction)
  const [mode, setMode] = useState('terms')
  const [status, setStatus] = useState(null)
  const [checking, setChecking] = useState(false)
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState('idle')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [audio, setAudio] = useState(null)
  const [result, setResult] = useState(null)
  const [text, setText] = useState('')
  const [history, setHistory] = useState(readHistory)
  const active = useRef({ epoch: 0, open, recorder: null, stream: null, controller: null, timer: null, checkController: null })
  active.current.open = open
  active.current.processing = busy || recording
  const refresh = async () => {
    const current = active.current
    current.checkController?.abort()
    const controller = new AbortController()
    current.checkController = controller
    setChecking(true)
    try {
      const data = await json(await fetch(apiUrl('dictation/status'), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) }))
      if (!controller.signal.aborted && current.open) { setStatus(data); setError('') }
    } catch (reason) { if (!controller.signal.aborted && current.open) setError(reason.message) }
    finally { if (current.checkController === controller) setChecking(false) }
  }
  const cancel = () => {
    const current = active.current
    current.epoch++
    current.controller?.abort()
    clearInterval(current.timer)
    if (current.recorder?.state === 'recording') current.recorder.stop()
    current.stream?.getTracks().forEach(track => track.stop())
    current.stream = null
    current.recorder = null
    current.timer = null
    setRecording(false); setBusy(false); setPhase('idle')
  }
  useEffect(() => {
    if (open) void refresh()
    else cancel()
    return () => { active.current.checkController?.abort(); cancel() }
  }, [open])
  useEffect(() => {
    const escape = event => {
      if (event.key !== 'Escape' || !active.current.open || !active.current.processing) return
      event.preventDefault()
      cancel(); setNotice('已取消，原有结果仍保留')
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  const save = () => {
    try { parseDictationTerms(glossary); localStorage.setItem(STORAGE, JSON.stringify({ glossary, instruction })); setNotice('术语和表达偏好已保存在此浏览器'); setError('') }
    catch (reason) { setError(reason.message) }
  }
  const submit = async (file, settings = { glossary, instruction, mode }) => {
    if (!file || !active.current.open) return
    try { parseDictationTerms(settings.glossary) } catch (reason) { setError(reason.message); return }
    if (!file.size || file.size > 16 * 1024 * 1024) { setError('请选择非空且不超过 16 MB 的录音'); return }
    const current = active.current
    current.controller?.abort()
    const epoch = ++current.epoch
    const controller = new AbortController()
    current.controller = controller
    setAudio(file); setBusy(true); setPhase('transcribing'); setError(''); setNotice('')
    try {
      const form = new FormData()
      form.append('audio', file); form.append('mode', settings.mode); form.append('glossary', settings.glossary); form.append('instruction', settings.instruction)
      const data = await json(await fetch(apiUrl('dictation/transcribe'), { method: 'POST', body: form, signal: controller.signal }))
      if (current.epoch !== epoch || !current.open) return
      setResult(data); setText(data.text)
      const item = {
        id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        createdAt: new Date().toISOString(),
        text: data.text,
        raw: data.raw || '',
        mode: data.mode || settings.mode,
        totalMs: Number(data.totalMs) || 0,
        polished: Boolean(data.polished),
        changes: Array.isArray(data.changes) ? data.changes : [],
        warning: data.warning || '',
      }
      const nextHistory = [item, ...history.filter(entry => entry.id !== item.id)].slice(0, HISTORY_LIMIT)
      setHistory(nextHistory)
      if (!saveHistory(nextHistory)) setNotice('本机历史空间不足；本次结果仍可使用，但未保存到历史')
      else setNotice('结果已保存在此浏览器的本机历史')
      if (!data.text) setNotice('未识别到文字，请检查录音后重试')
    } catch (reason) { if (current.epoch === epoch && reason.name !== 'AbortError') setError(reason.message) }
    finally { if (current.epoch === epoch) { setBusy(false); setPhase('idle'); current.controller = null } }
  }
  const restoreHistory = item => {
    setResult(item); setText(item.text); setMode(item.mode || 'terms'); setAudio(null); setError(''); setNotice('已从本机历史恢复结果')
  }
  const removeHistoryItem = id => {
    const nextHistory = history.filter(item => item.id !== id)
    setHistory(nextHistory)
    saveHistory(nextHistory)
  }
  const clearHistory = () => {
    if (!history.length || !window.confirm('清除保存在此浏览器中的全部听写历史？')) return
    setHistory([])
    saveHistory([])
    setNotice('本机听写历史已清除')
  }
  const exportHistory = () => {
    if (!history.length) return
    const content = history.map(({ id, createdAt, text: transcript, raw, mode: entryMode, totalMs, polished, changes }) => JSON.stringify({ id, createdAt, text: transcript, raw, mode: entryMode, totalMs, polished, changes })).join('\n')
    const url = URL.createObjectURL(new Blob([content], { type: 'application/x-ndjson;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = `lingora-dictation-${new Date().toISOString().slice(0, 10)}.jsonl`; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) { setError('当前环境不支持录音，请导入音频文件'); return }
    const current = active.current
    const settings = { glossary, instruction, mode }
    try { parseDictationTerms(settings.glossary) } catch (reason) { setError(reason.message); return }
    const epoch = ++current.epoch
    let stream, timer
    setBusy(true); setPhase('preparing'); setError(''); setNotice('')
    try {
      stream = await acquireMicrophoneStream(navigator.mediaDevices)
      if (!current.open || current.epoch !== epoch) { stream.getTracks().forEach(track => track.stop()); return }
      current.stream = stream
      const mimeType = selectRecorderMimeType()
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      current.recorder = recorder
      const chunks = []
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onerror = () => { if (current.epoch === epoch) { cancel(); setError('录音失败，请检查麦克风或导入文件') } }
      recorder.onstop = () => {
        clearInterval(timer)
        stream.getTracks().forEach(track => track.stop())
        if (!current.open || current.epoch !== epoch) return
        setRecording(false); setBusy(false)
        const type = recorder.mimeType || mimeType || 'audio/webm'
        const extension = type.includes('mp4') ? 'm4a' : type.includes('wav') ? 'wav' : 'webm'
        void submit(new File(chunks, `语音输入.${extension}`, { type }), settings)
      }
      recorder.start(250); setSeconds(0); setRecording(true); setBusy(false); setPhase('recording')
      const started = Date.now()
      timer = current.timer = setInterval(() => {
        const elapsed = Math.floor((Date.now() - started) / 1000)
        setSeconds(elapsed)
        // Leave room for encoder padding below the server's two-minute limit.
        if (elapsed >= 119 && recorder.state === 'recording') recorder.stop()
      }, 250)
    } catch (reason) { stream?.getTracks().forEach(track => track.stop()); if (current.epoch === epoch) { setBusy(false); setPhase('idle'); setError(reason.name === 'NotAllowedError' ? '麦克风权限未开启，可以允许录音或导入文件' : reason.message) } }
  }
  return <section hidden={!open} className="dictation-panel" aria-label="本地专业语音输入">
    <header className="dictation-heading"><span className="dictation-eyebrow">专业语音输入</span><h2>说出想法，留下准确的文字。</h2><p>录音结束后自动识别。保留术语拼写，也保留你的表达。</p><small>音频和文字在当前 Gateway 所在电脑处理，不调用云端识别或润色服务。</small></header>
    <div className="dictation-grid">
      <div className="dictation-controls">
        <fieldset disabled={busy || recording} className="dictation-modes"><legend>你希望怎样整理？</legend>{[['raw', '原样转写', '保留识别结果'], ['terms', '术语纠正', '热词提示与准确拼写'], ['polish', '表达整理', '再用本地模型整理语句']].map(([value, label, detail]) => <label key={value} className={mode === value ? 'selected' : ''}><input type="radio" name="dictation-mode" value={value} checked={mode === value} onChange={() => setMode(value)} /><strong>{label}</strong><small>{detail}</small></label>)}</fieldset>
        <div className="dictation-capture">
          <button type="button" className="voice-primary-btn dictation-record" disabled={busy || checking || (!recording && !status?.ready)} onClick={() => recording ? active.current.recorder?.stop() : void start()}>{recording ? <Square size={20} /> : <Mic size={20} />}{recording ? `结束并识别 · ${formatRecordingTime(seconds)}` : '开始录音'}</button>
          <span>最长 2 分钟 · 结束后自动处理</span>
          <label className="dictation-upload"><Upload size={16} />或导入一段录音<input aria-label="导入专业语音录音" type="file" accept=".wav,.webm,.mp3,.m4a,.ogg,.mp4" disabled={busy || recording || !status?.ready} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void submit(file) }} /></label>
          {(busy || recording) && <button type="button" onClick={() => { cancel(); setNotice('已取消，原有结果仍保留') }}>取消本次输入</button>}
        </div>
        <div className="dictation-readiness" role="status"><strong>{checking ? '正在检查本地环境…' : status?.ready ? `${status.engine} 已就绪` : '本地识别尚未就绪'}</strong>{status?.ready && <small>{status.model}{status.model?.includes('tiny') ? ' · 轻量模型，专业词与中英混说请校对' : ''}</small>}{status && !status.ready && <p>{status.setupHint || '请安装本地识别运行时、模型和 FFmpeg。'}</p>}{mode === 'polish' && <p>{status?.polishReady ? `${status.polishModel} 本地润色已就绪` : `润色模型未就绪：需要 Ollama 中的 ${status?.polishModel || 'qwen3:0.6b'}。仍可识别并保留术语纠正结果。`}</p>}<button type="button" disabled={busy || recording || checking} onClick={refresh}>重新检查环境</button></div>
        <details className="dictation-preferences"><summary>专业词典与表达偏好</summary><fieldset disabled={busy || recording}><label>专业词典<textarea aria-label="专业词典" rows={8} maxLength={4000} value={glossary} onChange={event => setGlossary(event.target.value)} /></label><small>每行一个术语：标准拼写 = 别名一, 别名二。最多 32 条；仅替换你明确列出的别名。</small><label>表达偏好<textarea aria-label="表达偏好" rows={2} maxLength={1000} value={instruction} onChange={event => setInstruction(event.target.value)} placeholder="例如：保留英文术语，整理成简短段落" /></label><button type="button" onClick={save}>保存偏好</button></fieldset></details>
      </div>
      <div className="dictation-result">
        <div className="dictation-result-title"><h3>{result ? '可直接使用的文字' : '你的文字会出现在这里'}</h3>{result && <CheckCircle2 size={18} aria-hidden="true" />}</div>
        {busy && <p role="status">{phase === 'preparing' ? '正在准备麦克风…' : '正在本地识别与整理，首次使用需要加载模型…'} 按 Esc 可取消，原有结果会保留。</p>}
        {error && <p role="alert" className="settings-error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {result ? <><textarea className="dictation-text" aria-label="专业语音输入结果" value={text} onChange={event => setText(event.target.value)} /><div className="dictation-result-actions"><button type="button" className="voice-primary-btn" disabled={!text} onClick={async () => { try { await navigator.clipboard.writeText(text); setNotice('文字已复制') } catch { setError('复制失败，请选中文字手动复制') } }}><Copy size={16} />复制文字</button><span>{(result.totalMs / 1000).toFixed(1)} 秒 · {result.polished ? '已本地润色' : result.mode === 'raw' ? '原始转写' : '已处理术语'}</span></div>{result.warning && <p role="status">{result.warning}</p>}<details><summary>查看原始转写与术语变化</summary><p className="dictation-original">{result.raw || '无识别文字'}</p>{result.changes.map((change, index) => <p key={index}>{change.from} → {change.to}</p>)}{!result.changes.length && <p>没有额外替换的术语。</p>}<button type="button" onClick={() => setText(result.raw)}>恢复原始转写</button></details></> : <div className="dictation-empty"><FileExample /><p>例如：“用 MLX 跑 Qwen，通过 Ollama 整理 RAG 的会议笔记。”</p><small>结果可编辑、复制，并随时对照原始转写。</small></div>}
        {audio && !busy && !recording && <button type="button" className="dictation-retry" onClick={() => void submit(audio)}>用当前设置重新处理</button>}
        <details className="dictation-history">
          <summary>本机历史 · {history.length}</summary>
          {history.length > 0 ? <>
            <div className="dictation-history-actions"><span>仅保存文字和处理信息，不保存录音</span><button type="button" onClick={exportHistory}>导出 JSONL</button><button type="button" onClick={clearHistory}>清除</button></div>
            <ul>{history.map(item => <li key={item.id}><button type="button" className="dictation-history-entry" onClick={() => restoreHistory(item)}><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time><span>{item.text || '无识别文字'}</span></button><button type="button" className="dictation-history-remove" aria-label="删除这条听写历史" onClick={() => removeHistoryItem(item.id)}>删除</button></li>)}</ul>
          </> : <p className="dictation-history-empty">完成一次本地听写后，结果会保存在此浏览器。</p>}
        </details>
      </div>
    </div>
  </section>
}
function FileExample() { return <span className="dictation-example" aria-hidden="true">MLX <span>·</span> Qwen <span>·</span> RAG</span> }
