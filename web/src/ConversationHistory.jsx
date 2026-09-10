import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { History } from 'lucide-react'
import { apiUrl } from './app-paths.js'

export default function ConversationHistory({ currentId, onOpen, onNew }) {
 const [open,setOpen]=useState(false),[items,setItems]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0),[deleting,setDeleting]=useState(''),[pendingDelete,setPendingDelete]=useState(null),[notice,setNotice]=useState('')
 const currentSession = useRef(currentId)
 currentSession.current = currentId
 const confirmation = useRef(null)
 useEffect(()=>{ if(pendingDelete){confirmation.current?.scrollIntoView({block:'nearest'});confirmation.current?.focus()} },[pendingDelete])
 useEffect(()=>{
  if(!open)return undefined
  const abort=new AbortController();setLoading(true);setError('')
  fetch(apiUrl('conversations'),{signal:abort.signal,cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error('暂时无法读取会话列表');return response.json()}).then(data=>{if(!abort.signal.aborted)setItems(data.conversations||[])}).catch(reason=>{if(!abort.signal.aborted)setError(reason.message)}).finally(()=>{if(!abort.signal.aborted)setLoading(false)})
  return ()=>abort.abort()
 },[open,revision])
 const remove=async item=>{
  setDeleting(item.id);setError('');setNotice('')
  try {
   const response=await fetch(apiUrl(`conversations/${encodeURIComponent(item.id)}`),{method:'DELETE'});const data=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(response.status===409?'此会话还有进行中的任务，请完成或取消任务后再删除。':data.message||'删除失败，请重试')
   setItems(current=>current.filter(entry=>entry.id!==item.id))
   setPendingDelete(null);setNotice('会话已删除，资料、记忆和输出文件已保留。')
   if(item.id===currentSession.current)onNew()
  }catch(reason){setError(reason.message)}finally{setDeleting('')}
 }
 return <Dialog.Root open={open} onOpenChange={value=>{setOpen(value);if(!value)setPendingDelete(null)}}><Dialog.Trigger className="conversation-history-trigger ghost session-action" aria-label="历史会话" title="历史会话"><History size={16} strokeWidth={1.8} aria-hidden="true" /><span className="action-label">历史</span></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="conversation-settings-overlay"/><Dialog.Content className="conversation-settings-panel conversation-history-panel"><div className="conversation-settings-heading"><div><Dialog.Title>历史会话</Dialog.Title><Dialog.Description>重新进入之前的对话，继续交流与任务。</Dialog.Description></div><Dialog.Close className="ui-button--icon" aria-label="关闭历史会话">×</Dialog.Close></div><div className="history-toolbar"><button type="button" onClick={()=>{onNew();setOpen(false)}}>新建对话</button><button type="button" onClick={()=>setRevision(value=>value+1)}>刷新列表</button></div>{notice&&<p role="status">{notice}</p>}{pendingDelete&&<section ref={confirmation} tabIndex={-1} className="history-delete-confirm" aria-label="确认删除会话"><strong>删除这段会话？</strong><p title={pendingDelete.title}>{pendingDelete.title || '未命名对话'}</p><p>删除聊天记录并从历史列表移除，不删除资料、记忆或输出文件。</p><div><button type="button" disabled={Boolean(deleting)} onClick={()=>{setPendingDelete(null);setError('')}}>取消删除</button><button className="ui-button--danger" type="button" disabled={Boolean(deleting)} onClick={()=>remove(pendingDelete)}>{deleting?'删除中…':'确认删除会话'}</button></div></section>}{loading&&<p role="status">正在读取会话…</p>}{error&&<p role="alert">{error}</p>}{!loading&&!error&&!items.length&&<p>还没有保存的对话。</p>}<ul className="history-list">{items.map(item=><li key={item.id}><button className="ui-structural-button" type="button" aria-current={item.id===currentId?'page':undefined} onClick={()=>{if(item.id!==currentId)onOpen(item.id);setOpen(false)}}><strong title={item.title}>{item.title || '未命名对话'}</strong><small>{item.messageCount} 条消息 · {new Date(item.updatedAt).toLocaleDateString('zh-CN')}{item.id===currentId?' · 当前':''}</small></button><button className="ui-button--danger ui-button--sm" type="button" aria-label={`删除会话 ${item.title || '未命名对话'}`} disabled={Boolean(deleting)} onClick={()=>{setPendingDelete(item);setError('');setNotice('')}}>删除</button></li>)}</ul><p className="history-footnote">会话从历史列表移除后不再恢复；资料、记忆和输出文件会保留。</p></Dialog.Content></Dialog.Portal></Dialog.Root>
}
