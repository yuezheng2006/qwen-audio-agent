import { useEffect, useMemo, useRef, useState } from 'react'
import {
  MEMORY_SCOPE_LABELS,
  applyMemoryChanges,
  loadMemoryDocuments,
  memoryAppendChange,
  memoryBackupFilename,
  memoryBackupFromDocuments,
  memoryDeletionChange,
  memoryEditChange,
  memoryImportChanges,
  memoryItemsFromDocuments,
  parseMemoryBackup,
  serializeMemoryBackup,
} from './memory-control.js'
import './memory-control.css'
import { Icon } from './ui/icons.jsx'
import { apiUrl } from './app-paths.js'
import { PERSON_BUNDLE_KIND, parsePersonBundle } from '../../shared/person-bundle.mjs'
import { memoryCapabilityView } from './memory-capability.js'

export default function MemoryControlPanel({
  active = true,
  compact = false,
  runtime = null,
}) {
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [scope, setScope] = useState('memory')
  const [editingId, setEditingId] = useState('')
  const [editText, setEditText] = useState('')
  const [refresh, setRefresh] = useState(0)
  const fileInput = useRef(null)
  const items = useMemo(() => memoryItemsFromDocuments(documents), [documents])
  const capability = runtime ? memoryCapabilityView(runtime) : null

  useEffect(() => {
    if (!active) return undefined
    const controller = new AbortController()
    setLoading(true)
    setError('')
    loadMemoryDocuments(controller.signal)
      .then(next => {
        if (controller.signal.aborted) return
        setDocuments(next)
        setLoading(false)
      })
      .catch(reason => {
        if (controller.signal.aborted) return
        setDocuments([])
        setLoading(false)
        setError(reason.message || '暂时无法读取记忆，请检查服务后重试。')
      })
    return () => controller.abort()
  }, [active, refresh])

  async function apply(build) {
    setBusy(true)
    setError('')
    try {
      await applyMemoryChanges([build()])
      setDocuments(await loadMemoryDocuments())
      setEditingId('')
      setDraft('')
    } catch (reason) {
      if (reason?.stale) setRefresh(value => value + 1)
      setError(reason.message || '无法保存记忆。')
    } finally {
      setBusy(false)
    }
  }

  function exportBackup() {
    try {
      const { backup, truncated } = memoryBackupFromDocuments(documents)
      if (!backup.documents.length) {
        setError('暂无可以导出的记忆。')
        return
      }
      const blob = new Blob([serializeMemoryBackup(backup)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = memoryBackupFilename()
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setError(truncated ? '已导出当前可见内容；过长部分未包含在备份中。' : '')
    } catch (reason) {
      setError(reason.message || '无法导出记忆。')
    }
  }

  async function exportPerson() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(apiUrl('persons/active?memory=1'), { cache: 'no-store' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || '无法导出人物包。')
      const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `lingora-person-${payload.person?.id || 'active'}.json`
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch (reason) {
      setError(reason.message || '无法导出人物包。')
    } finally {
      setBusy(false)
    }
  }

  async function importBackup(file) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (parsed?.kind === PERSON_BUNDLE_KIND) {
        const bundle = parsePersonBundle(parsed)
        if (!window.confirm('导入人物包会写入本机人物目录，不含密钥。继续？')) return
        const response = await fetch(apiUrl('persons/import'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bundle),
        })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload.error || '无法导入人物包。')
        setError('')
        return
      }
      const backup = parseMemoryBackup(parsed)
      if (!window.confirm('导入会替换对应类型的记忆，不会写入密钥。继续？')) return
      const changes = memoryImportChanges(documents, backup)
      if (!changes.length) {
        setError('备份与当前记忆相同，无需导入。')
        return
      }
      await applyMemoryChanges(changes)
      setDocuments(await loadMemoryDocuments())
      setEditingId('')
    } catch (reason) {
      if (reason?.stale) setRefresh(value => value + 1)
      setError(reason.message || '无法导入记忆或人物包。')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return (
    <div className={`memory-control${compact ? ' memory-control-compact' : ''}`}>
      {capability && (
        <section className="memory-provider-status" data-state={capability.state} aria-label="当前记忆能力">
          <div>
            <strong>{capability.label}</strong>
            <span>{capability.status}</span>
          </div>
          <p>{capability.summary}</p>
          {capability.details.length > 0 && (
            <ul aria-label="记忆能力详情">
              {capability.details.map(detail => <li key={detail}>{detail}</li>)}
            </ul>
          )}
        </section>
      )}
      {!compact && (
        <p>改动立即生效。导出不含密钥。人物包可带走人设、风格特征和记忆。</p>
      )}
      <div className="memory-control-toolbar">
        <b>{compact ? '已保存的记忆' : '条目'}</b>
        <div className="memory-control-toolbar-actions">
          <button type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading || busy}>
            <Icon name="refresh" size={14} /> {compact ? '刷新记忆' : '刷新'}
          </button>
          <button type="button" onClick={exportBackup} disabled={loading || busy}>
            <Icon name="download" size={14} /> 导出记忆
          </button>
          <button type="button" onClick={exportPerson} disabled={loading || busy}>
            <Icon name="download" size={14} /> 导出人物包
          </button>
          <button type="button" onClick={() => fileInput.current?.click()} disabled={loading || busy}>
            <Icon name="upload" size={14} /> 导入
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="导入记忆文件"
            onChange={event => void importBackup(event.target.files?.[0])}
          />
        </div>
      </div>
      {loading ? <p role="status">正在读取记忆…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!loading && !error && items.length === 0 ? <p>暂无已保存的记忆。</p> : null}
      {items.length > 0 && (
        <ul className="memory-control-list" aria-label="已保存的记忆">
          {items.map(item => (
            <li key={item.id} className="memory-control-item">
              {editingId === item.id ? (
                <form
                  className="memory-control-edit"
                  onSubmit={event => {
                    event.preventDefault()
                    apply(() => memoryEditChange(documents, item, editText))
                  }}
                >
                  <label>
                    <span className="visually-hidden">修改记忆</span>
                    <input
                      value={editText}
                      onChange={event => setEditText(event.target.value)}
                      disabled={busy}
                      aria-label={`修改记忆：${item.text}`}
                    />
                  </label>
                  <button type="submit" disabled={busy || !editText.trim()}>保存</button>
                  <button type="button" disabled={busy} onClick={() => setEditingId('')}>取消</button>
                </form>
              ) : (
                <>
                  <div>
                    <span>{item.text}</span>
                    <small>
                      {item.scopeLabel}
                      {item.section ? ` · ${item.section}` : ''}
                    </small>
                  </div>
                  <div className="memory-control-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(item.id)
                        setEditText(item.text)
                      }}
                    >
                      <Icon name="file" size={14} /> 修改
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`忘记记忆：${item.text}`}
                      onClick={() => apply(() => memoryDeletionChange(documents, item))}
                    >
                      <Icon name="trash" size={14} /> 忘记
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="memory-control-add"
        onSubmit={event => {
          event.preventDefault()
          apply(() => memoryAppendChange(documents, { scope, text: draft }))
        }}
      >
        <label>
          <span>新增</span>
          <select
            aria-label="记忆类型"
            value={scope}
            disabled={busy}
            onChange={event => setScope(event.target.value)}
          >
            {Object.entries(MEMORY_SCOPE_LABELS).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="visually-hidden">新记忆</span>
          <input
            value={draft}
            disabled={busy}
            onChange={event => setDraft(event.target.value)}
            placeholder="例如：讨论活动时先说时间和地点"
            aria-label="新记忆"
          />
        </label>
        <button type="submit" disabled={busy || !draft.trim()}><Icon name="plus" size={14} /> 记住</button>
      </form>
    </div>
  )
}
