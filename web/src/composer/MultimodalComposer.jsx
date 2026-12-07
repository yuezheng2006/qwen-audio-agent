import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MAX_INPUT_FILE_BYTES,
  createInputFilePart,
  inputPartLabel,
  withAttachmentAnchors,
} from '../../../shared/input-parts.mjs'
import { t } from '../i18n.js'
import * as Dialog from '@radix-ui/react-dialog'
import { Plus } from 'lucide-react'
import { Icon } from '../ui/icons.jsx'
import LocalResourcesPanel, { resourceRequest } from '../LocalResourcesPanel.jsx'
import PhotoCapture from './PhotoCapture.jsx'
import { blobToBase64 } from './camera-input.js'

function filePart(file, sourceType = 'file') {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_INPUT_FILE_BYTES) {
      reject(new Error(t('文件 {name} 超过 8 MB 限制', { name: file.name })))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error || new Error(t('无法读取文件')))
    reader.onload = () => {
      resolve({
        id: crypto.randomUUID(),
        file: {
          mime: file.type || 'application/octet-stream',
          filename: file.name,
          url: String(reader.result || ''),
          sourceType,
        },
      })
    }
    reader.readAsDataURL(file)
  })
}

export default function MultimodalComposer({
  onSend,
  compact = false,
  draftRequest = null,
  initialDraft = null,
  onDraftChange,
}) {
  const [text, setText] = useState(initialDraft?.text || '')
  const [attachments, setAttachments] = useState(initialDraft?.attachments || [])
  const [error, setError] = useState('')
  const [resources, setResources] = useState(initialDraft?.resources || [])
  const [resourceOpen, setResourceOpen] = useState(false)
  const [sending, setSending] = useState(false)
  useEffect(() => { onDraftChange?.({ text, attachments, resources }) }, [text, attachments, resources, onDraftChange])
  const [photoOpen, setPhotoOpen] = useState(false)
  const picker = useRef(null)
  const resourceTrigger = useRef(null)
  const textInput = useRef(null)
  useEffect(() => {
    if (!draftRequest) return
    setText(draftRequest.text || '')
    setError('')
    textInput.current?.focus()
  }, [draftRequest])
  const draftGeneration = useRef(0)
  useEffect(() => () => { draftGeneration.current += 1 }, [])

  const addFiles = useCallback(async (fileList, sourceType = 'file') => {
    const files = [...fileList]
    if (!files.length) return
    const generation = draftGeneration.current
    try {
      const next = await Promise.all(files.map(file => filePart(file, sourceType)))
      if (generation !== draftGeneration.current) return
      setAttachments(current => generation === draftGeneration.current
        ? [...current, ...next.map((item, index) => ({
            id: item.id,
            part: createInputFilePart(item.file, current.length + index),
          }))]
        : current)
      setError('')
    } catch (reason) {
      if (generation !== draftGeneration.current) return
      setError(reason?.message || String(reason))
    }
  }, [])

  const submit = async event => {
    event.preventDefault()
    if (sending) return
    let content = text.trim()
    if (!content && !attachments.length && !resources.length) return
    if (resources.length) {
      setSending(true)
      try {
        const current = await resourceRequest()
        if (current.toolsSupported !== true) throw new Error('当前执行端不支持本机资源工具，请切换执行端或移除资源。')
        if (resources.some(resource => !current.resources?.some(item => item.id === resource.id))) throw new Error('部分资源授权已失效或被撤销，请移除后重新选择。')
        content += '\n\n用户为此对话选用了以下只读本机资源。请通过 qwen_audio_agent_resource_list / qwen_audio_agent_resource_read 按 resource_id 浏览或读取，不要改写原文件。\n' + resources.map(item => `${item.name}：${item.id}`).join('\n')
      } catch (reason) { setError(reason.message); setSending(false); return }
    }
    const parts = withAttachmentAnchors([
      ...(content ? [{ type: 'text', text: content }] : []),
      ...attachments.map(item => item.part),
    ])
    if (!onSend(parts)) {
      setError(t('Gateway 尚未连接'))
      setSending(false)
      return
    }
    // Reads started for the submitted draft must not populate the next one.
    draftGeneration.current += 1
    setText('')
    setResources([])
    setSending(false)
    setAttachments([])
    setError('')
  }

  return <form
    className="multimodal-composer"
    onSubmit={submit}
    onDragOver={event => event.preventDefault()}
    onDrop={event => {
      event.preventDefault()
      addFiles(event.dataTransfer.files)
    }}
  >
    {resources.length > 0 && <div className="composer-resources">{resources.map(resource => <span className="composer-resource-chip" key={resource.id}><span title={resource.path}>{resource.name} · 只读</span><button type="button" className="ui-button--icon" aria-label={`移除资源 ${resource.name}`} disabled={sending} onClick={() => setResources(current => current.filter(item => item.id !== resource.id))}>×</button></span>)}</div>}
    <Dialog.Root open={resourceOpen} onOpenChange={setResourceOpen}><Dialog.Portal><Dialog.Overlay className="resource-dialog-overlay" /><Dialog.Content className="resource-dialog resource-manager-dialog" onCloseAutoFocus={event => { event.preventDefault(); resourceTrigger.current?.focus() }}>
      <header className="resource-dialog-heading"><div><Dialog.Title>添加对话资源</Dialog.Title><Dialog.Description>发送文件副本，或选择允许读取的本机资源。选择后仍需点击发送。</Dialog.Description></div><Dialog.Close className="ui-button--icon" aria-label="关闭对话资源"><Icon name="close" size={16} /></Dialog.Close></header>
      <LocalResourcesPanel onSelect={resource => { setResources(current => [...current.filter(item => item.id !== resource.id), resource]); setResourceOpen(false) }} onAttachCopy={() => { setResourceOpen(false); picker.current?.click() }} />
    </Dialog.Content></Dialog.Portal></Dialog.Root>
    {attachments.length > 0 && <div className="composer-attachments">
      {attachments.map((item, index) => <span className="composer-attachment" key={item.id}>
        <span>{inputPartLabel(item.part, index)}</span>
        <button
          type="button"
          aria-label={t('移除附件')}
          onClick={() => setAttachments(current => current.filter(entry => entry.id !== item.id))}
        >×</button>
      </span>)}
    </div>}
    {photoOpen && <PhotoCapture
      onClose={() => setPhotoOpen(false)}
      onCapture={async (blob, isCurrent) => {
        const image = await blobToBase64(blob)
        if (!isCurrent()) return false
        const id = crypto.randomUUID()
        const filename = `photo-${Date.now()}.jpg`
        setAttachments(current => isCurrent() ? [...current, {
          id, part: createInputFilePart({ mime: 'image/jpeg', filename,
            url: `data:image/jpeg;base64,${image}` }, current.length),
        }] : current)
        setError('')
        return true
      }}
    />}
    <div className="composer-row">
      <div className="composer-tools" role="group" aria-label={t('添加内容')}>
        <button
          className="composer-attach"
          ref={resourceTrigger}
          disabled={sending}
          type="button"
          title={t('添加图片、文件或本机资源')}
          aria-label={t('添加图片、文件或本机资源')}
          onClick={() => setResourceOpen(true)}
        ><Plus size={18} strokeWidth={1.8} aria-hidden="true" /></button>
        <button className="composer-photo" type="button" disabled={sending} title={t('拍照')} aria-label={t('拍照')}
          onClick={() => setPhotoOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6l2-3h4l2 3h4v15H4V6z" /><circle cx="12" cy="13" r="4" /></svg>
        </button>
      </div>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={event => {
          addFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <textarea
        ref={textInput}
        className="ui-control--composer"
        aria-label="对话输入"
        disabled={sending}
        value={text}
        rows="1"
        placeholder={compact
          ? t('输入文字或图片')
          : t('输入文字，或粘贴、拖入图片和文件')}
        onChange={event => setText(event.target.value)}
        onPaste={event => {
          const files = event.clipboardData?.files
          if (!files?.length) return
          event.preventDefault()
          addFiles(files, 'clipboard')
        }}
        onKeyDown={event => {
          // Enter may confirm an IME candidate instead of sending the draft.
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
          if (event.key === 'Enter' && !event.shiftKey) submit(event)
        }}
      />
      <button className="composer-send" type="submit" disabled={sending}>{sending ? '核验资源…' : t('发送')}</button>
    </div>
    {error && <small className="composer-error" role="alert">{error}</small>}
  </form>
}
