import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Button } from './ui/button.jsx'
import { Icon } from './ui/icons.jsx'
import { apiUrl } from './app-paths.js'
import { chooseLocalResource, isNativeClient } from './desktop-bridge.js'

export async function resourceRequest(path = '', options = {}) {
  let response
  try {
    response = await fetch(apiUrl(`local-resources${path}`), { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } })
  } catch { throw new Error('无法连接本机资源服务，请检查本机服务连接后重试。') }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || '本机资源服务不可用，请重试。')
  return data
}

export default function LocalResourcesPanel({ active = true, onSelect, onAttachCopy }) {
  const opener = useRef(null)
  const [resources, setResources] = useState([])
  const [toolsSupported, setToolsSupported] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState(null)
  const refresh = async () => {
    setLoading(true)
    try { const data = await resourceRequest(); setResources(data.resources || []); setToolsSupported(data.toolsSupported); setError('') }
    catch (reason) { setError(reason.message) }
    finally { setLoading(false) }
  }
  useEffect(() => {
    if (!active) return undefined
    let cancelled = false
    resourceRequest().then(data => { if (!cancelled) { setResources(data.resources || []); setToolsSupported(data.toolsSupported); setError('') } })
      .catch(reason => { if (!cancelled) setError(reason.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [active])
  const choose = async (kind, trigger) => {
    opener.current = trigger
    setError(''); setNotice('')
    setDraft({ kind, path: '', duration: 'runtime' })
  }
  const browse = async () => {
    setBusy(true)
    try { const path = await chooseLocalResource(draft.kind); if (path) setDraft(current => current && ({ ...current, path })) }
    catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const save = async event => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const data = await resourceRequest('', { method: 'POST', body: JSON.stringify(draft) })
      setResources(current => [...current.filter(item => item.id !== data.resource.id), data.resource])
      setDraft(null); setNotice('已允许受控工具只读访问。')
      if (toolsSupported === true) onSelect?.(data.resource)
    } catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  const revoke = async resource => {
    setBusy(true); setError('')
    try { await resourceRequest(`/${encodeURIComponent(resource.id)}`, { method: 'DELETE' }); setResources(current => current.filter(item => item.id !== resource.id)); setNotice('已撤销，后续受控读取将被拒绝。已发送的内容不会自动删除。') }
    catch (reason) { setError(reason.message) }
    finally { setBusy(false) }
  }
  return <section className="local-resources" aria-label="本机资源">
    <div className="local-resource-heading"><Icon name="shield" size={20} /><h2>本机资源</h2></div>
    <p className="local-resource-intro">只读访问你指定的文件或文件夹。</p>
    <div className="local-resource-actions resource-choice-grid">
      <button type="button" disabled={busy} onClick={event => choose('file', event.currentTarget)}><Icon name="file" size={16} /> 选择文件</button>
      <button type="button" disabled={busy} onClick={event => choose('directory', event.currentTarget)}><Icon name="folder" size={16} /> 选择文件夹</button>
      {onAttachCopy && <button type="button" onClick={onAttachCopy}><Icon name="plus" size={16} /> 发送文件副本</button>}
    </div>
    <details className="local-resource-details"><summary>权限与支持范围</summary><p>只读授权仅约束聆界的资源工具；执行端自带的文件、命令和技能权限仍由其自身管理。使用在线模型时，读取内容可能交给该模型处理。</p><p>支持文本、Markdown、CSV 等 UTF-8 文件，仅读取前 64 KB；PDF、Excel 和音视频暂不通过此入口解析。</p></details>
    {!draft && error && <p role="alert"><span>{error}</span> <button type="button" disabled={loading || busy} onClick={refresh}>重试</button></p>}
    {notice && <p role="status">{notice}</p>}
    {toolsSupported === false && <p role="status">当前执行端尚不支持资源工具。可以管理授权，切换到支持的执行端后再用于对话。</p>}
    <div className="local-resource-list" aria-label="已授权资源">
      {loading ? <p role="status">正在读取授权…</p> : !resources.length && !error ? <p>尚未授权。选择本次需要使用的文件即可开始。</p> : null}
      {resources.map(resource => <div className="local-resource-row" key={resource.id}>
        {resource.kind === 'directory' ? <Icon name="folder" size={20} /> : <Icon name="file" size={20} />}
        <div className="local-resource-copy"><strong>{resource.name}</strong><span className="local-resource-path">{resource.path}</span><small>仅查看 · {resource.duration === 'persistent' ? '持续授权，直到撤销' : '本机服务重启后失效'}</small></div>
        <div className="local-resource-actions">{onSelect && <button type="button" disabled={busy || toolsSupported !== true} onClick={() => onSelect(resource)}>用于对话</button>}<button type="button" disabled={busy} aria-label={`撤销 ${resource.name} 的访问`} onClick={() => revoke(resource)}>撤销</button></div>
      </div>)}
    </div>
    <Dialog.Root open={Boolean(draft)} onOpenChange={open => { if (!open && !busy) setDraft(null) }}>
      <Dialog.Portal>
        <Dialog.Overlay className="resource-dialog-overlay" />
        <Dialog.Content
          className="resource-dialog"
          onCloseAutoFocus={event => {
            event.preventDefault()
            requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus() })
          }}
          onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
          onPointerDownOutside={event => { if (busy) event.preventDefault() }}
        >
          <header className="resource-dialog-heading">
            <div>
              <Dialog.Title>允许只读访问{draft?.kind === 'directory' ? '文件夹' : '文件'}</Dialog.Title>
              <Dialog.Description>选定范围后助手只读访问，保存不会自动发送对话。</Dialog.Description>
            </div>
            <Dialog.Close className="ui-button--icon" aria-label="关闭资源授权" disabled={busy}>
              <Icon name="close" size={16} />
            </Dialog.Close>
          </header>
          <form onSubmit={save} className="resource-grant-form">
            <div className="resource-grant-body">
              <label className="resource-grant-field">
                <span>完整路径</span>
                <span className="resource-grant-path">
                  <input
                    aria-label="资源完整路径"
                    autoComplete="off"
                    required
                    value={draft?.path || ''}
                    onChange={event => setDraft(current => current && ({ ...current, path: event.target.value }))}
                    placeholder="例如 /Users/你的用户名/Documents/报名表.csv"
                    disabled={busy}
                  />
                  {isNativeClient() && (
                    <Button disabled={busy} onClick={browse}>浏览本机…</Button>
                  )}
                </span>
              </label>
              <label className="resource-grant-field">
                <span>有效期</span>
                <select
                  aria-label="资源授权有效期"
                  value={draft?.duration || 'runtime'}
                  disabled={busy}
                  onChange={event => setDraft(current => ({ ...current, duration: event.target.value }))}
                >
                  <option value="runtime">本机服务重启前</option>
                  <option value="persistent">持续授权，直到我撤销</option>
                </select>
              </label>
              <p className="resource-grant-note">
                {draft?.kind === 'directory'
                  ? '只读此文件夹及其子文件夹，不跟随符号链接。'
                  : '只读这一个文件，不包含旁边的其他文件。'}
                {' '}不会新增、修改或删除。当前用户的对话均可使用，可在设置 → 本机资源撤销。
              </p>
              {error && <p role="alert">{error}</p>}
            </div>
            <div className="resource-grant-footer">
              <Dialog.Close asChild>
                <Button disabled={busy}>取消</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={busy || !draft?.path.trim()}>
                {busy ? '正在保存…' : '允许只读访问'}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </section>
}
