import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { DEMO_SCENARIOS, demoAssetUrl } from './demo-catalog.js'
import { isNativeClient } from './desktop-bridge.js'
import NativeSamplePreview from './NativeSamplePreview.jsx'
import './demo-library.css'

function NativeDemoVideo({ file }) {
  const [source, setSource] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch(demoAssetUrl(file.path), { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('视频样本暂时无法读取，可下载后播放。')
      const blob = await response.blob()
      const reader = new FileReader()
      reader.onload = () => { if (!controller.signal.aborted) setSource(reader.result) }
      reader.onerror = () => { if (!controller.signal.aborted) setError('视频样本读取失败，可下载后播放。') }
      reader.readAsDataURL(blob)
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message) })
    return () => controller.abort()
  }, [file.path])
  return error ? <p role="alert">{error}</p> : source ? <video controls preload="none" src={source} aria-label={file.label} /> : <p role="status">正在准备视频样本…</p>
}

export default function DemoLibraryPanel({ open, onOpenChange, onConversation, onNavigate, onAppendText }) {
  const [selected, setSelected] = useState((DEMO_SCENARIOS.find(item => item.recommended && item.appendFile) || DEMO_SCENARIOS.find(item => item.appendFile) || DEMO_SCENARIOS[0]).id)
  const [preview, setPreview] = useState({ text: '', file: null, error: '' })
  const [pendingFile, setPendingFile] = useState(null)
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)
  const appendRequest = useRef(null)
  useEffect(() => () => appendRequest.current?.abort(), [open, selected])
  const actionLabels = { launchpad: '去播客', podcast: '去播客', gallery: '去试听声音', design: '去设计声音', clone: '去录制样本', stories: '去编排节目', reading: '去导入短书', transcribe: '去转录音频', translate: '去实时翻译', dub: '去视频配音', catalogue: '去查看模型', library: '去导入资料' }
  const groups = ['先试这 3 个', ...new Set(DEMO_SCENARIOS.filter(item => !item.recommended).map(item => item.group))]
  const appendSample = async () => {
    if (adding) return
    const controller = new AbortController()
    appendRequest.current = controller
    setAdding(true); setNotice('')
    try {
      const response = await fetch(demoAssetUrl(scenario.appendFile), { signal: controller.signal })
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('样本暂时无法读取，请再次点击重试。原文稿未改变。')
      const text = await response.text()
      if (!text.trim()) throw new Error('样本文稿为空，请稍后重试。原文稿未改变。')
      if (!controller.signal.aborted) finish(() => onAppendText(text))
    } catch (error) { if (!controller.signal.aborted) setNotice(error.message) }
    finally { setAdding(false) }
  }
  const detailRef = useRef(null)
  useEffect(() => { if (open) detailRef.current?.scrollTo(0, 0) }, [open, selected])
  const opener = useRef(null)
  const actionClose = useRef(false)
  const finish = action => { actionClose.current = true; action(); onOpenChange(false) }
  const scenario = DEMO_SCENARIOS.find(item => item.id === selected) || DEMO_SCENARIOS[0]
  useEffect(() => {
    if (!open || !pendingFile) return undefined
    const controller = new AbortController()
    fetch(demoAssetUrl(pendingFile.path), { signal: controller.signal })
      .then(async response => {
        if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('样本暂时无法读取，请重试。')
        return response.text()
      })
      .then(text => { if (!controller.signal.aborted) setPreview({ text, file: pendingFile, error: '' }) })
      .catch(error => { if (!controller.signal.aborted) setPreview({ text: '', file: pendingFile, error: error.message }) })
    return () => controller.abort()
  }, [open, pendingFile])
  const select = id => { setSelected(id); setPreview({ text: '', file: null, error: '' }); setPendingFile(null); setNotice('') }
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal><Dialog.Overlay className="demo-overlay" /><Dialog.Content className="demo-panel" onOpenAutoFocus={() => { opener.current = document.activeElement?.matches('button, a, input, textarea, select') ? document.activeElement : [...document.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === '样本与演示' || button.textContent.trim() === '样本与演示'); actionClose.current = false }} onCloseAutoFocus={event => { event.preventDefault(); if (!actionClose.current && opener.current?.isConnected) opener.current.focus() }}>
      <header className="demo-heading"><div><Dialog.Title>样本与演示</Dialog.Title><Dialog.Description>青禾书屋 · 虚构中文场景。从一段中文配音开始，按步骤体验。样本已准备好，生成由你主动发起。</Dialog.Description></div><Dialog.Close className="demo-close ui-button--icon" aria-label="关闭样本与演示">×</Dialog.Close></header>
      <div className="demo-layout"><nav className="demo-scenes" aria-label="演示场景">{groups.map(group => <section key={group} aria-label={group}><h3>{group}</h3>{DEMO_SCENARIOS.filter(item => group === '先试这 3 个' ? item.recommended : !item.recommended && item.group === group).map(item => <button type="button" className="ui-structural-button" key={item.id} aria-pressed={item.id === selected} onClick={() => select(item.id)}>{item.title}{item.recommended && <small>建议从这里开始</small>}</button>)}</section>)}</nav>
      <section ref={detailRef} className="demo-details" aria-label="演示详情"><h3>{scenario.title}</h3><p className="demo-goal">{scenario.summary || scenario.expected}</p><div className="demo-meta"><span>操作{scenario.duration || '约 3–5 分钟'}</span><span>{scenario.difficulty || '按步骤体验'}</span></div><p className="demo-sample-note">生成等待时间取决于所选服务。</p><div className="demo-preparation"><strong>开始前准备</strong><p className="demo-requirement">{scenario.requirement}</p></div><div className="demo-actions demo-start">{scenario.appendFile && <button type="button" className="ui-button--primary" disabled={adding} onClick={appendSample}>{adding ? '正在读取文稿…' : '带入文稿开始'}</button>}{scenario.prompt && <button type="button" onClick={() => finish(() => onConversation(scenario.prompt))}>填入对话</button>}{!scenario.appendFile && scenario.target !== 'conversation' && <button type="button" onClick={() => finish(() => onNavigate(scenario.target))}>{actionLabels[scenario.target] || '去合成'}</button>}</div><p className="demo-sample-note">{scenario.appendFile ? '只追加文稿，不自动生成。' : scenario.prompt ? '只填入草稿，请检查后再发送。' : '只打开页面，样本需下载后自行导入。'}</p>{notice && <p role="status">{notice}</p>}<h4>跟着步骤做</h4>
        <ol>{scenario.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <h4>核对结果</h4><p>{scenario.expected}</p>
        <h4>预置样本</h4><p className="demo-sample-note">以下是准备好的练习素材，不是本次生成结果。可先预览，也可下载使用。</p><div className="demo-files">{scenario.files.map(file => <div key={file.path} className="demo-file"><strong>{file.label}</strong><div><a href={demoAssetUrl(file.path)} download={file.path.split('/').pop()}>下载</a>{file.kind === 'text' && <button type="button" onClick={() => { setPreview({ text: '', file: null, error: '' }); setPendingFile({ ...file }) }}>预览</button>}</div>{open && file.kind === 'audio' && <>{isNativeClient() ? <NativeSamplePreview src={demoAssetUrl(file.path)} open={open} label={file.label} /> : <audio controls preload="none" src={demoAssetUrl(file.path)} aria-label={file.label} />}</>}{open && file.kind === 'video' && <>{isNativeClient() ? <NativeDemoVideo file={file} /> : <video controls preload="none" src={demoAssetUrl(file.path)} aria-label={file.label} />}</>}</div>)}</div>
        {pendingFile && <div className="demo-preview"><b>{pendingFile.label}</b>{preview.error ? <p role="alert">{preview.error}</p> : <textarea aria-label="样本文字预览" readOnly value={preview.text || '正在读取样本…'} rows={7} />}{preview.text && <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(preview.text); setNotice('已复制样本文字。') } catch { setNotice('无法自动复制，请选择预览文字后复制。') } }}>复制样本文字</button>}</div>}
        <details className="demo-help"><summary>遇到问题怎么办？</summary>{(Array.isArray(scenario.fallback) ? scenario.fallback : [scenario.fallback || '服务不可用时，可以先预览样本；到模型与配置检查准备条件后，再回来继续。']).map(item => <p key={item}>{item}</p>)}</details>
        {scenario.appendFile && <small>带入只会追加文稿，保留已有内容；进入播客后再选择声音并生成。</small>}
      </section></div>
      <footer className="demo-footer"><a href="/demos/lingora/lingora-demo-kit.zip" download="lingora-demo-kit.zip">下载完整样本包</a><span>文字为原创虚构资料；媒体为本机系统合成。需自行准备真人克隆录音。</span></footer>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
}
