import { useEffect, useState } from 'react'
import { AudioLines, Fingerprint, LibraryBig, Wand2 } from 'lucide-react'
import { apiUrl } from './app-paths.js'
import './studio-overview.css'

const STATUS = { ready: '依赖已就绪', configured: '已配置', missing: '待配置', unverified: '待验证', unknown: '待检查' }

const DAILY = [
  {
    id: 'gallery',
    view: 'gallery',
    title: '声音库',
    description: '为对话选用默认音色。',
    action: '打开声音库',
    icon: LibraryBig,
  },
  {
    id: 'design',
    view: 'design',
    title: '声音设计',
    description: '用一句话生成新声线。',
    action: '打开声音设计',
    icon: Wand2,
  },
  {
    id: 'clone',
    view: 'clone',
    title: '声音克隆',
    description: '用你有权使用的参考音频还原声线。',
    action: '打开声音克隆',
    icon: Fingerprint,
  },
]

export default function StudioOverview({ open, onNavigate, onOpenSettings, onOpenDemos, onOpenConversation, environment }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    let disposed = false
    const timeout = setTimeout(() => controller.abort(), 10000)
    setLoading(true); setError(''); setItems(null)
    fetch(apiUrl('studio/readiness'), { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.items)) throw new Error('暂时无法读取依赖状态，仍可进入各项功能。')
      if (!disposed) setItems(data.items)
    }).catch(reason => { if (!disposed) setError(reason.name === 'AbortError' ? '依赖检查超时，仍可进入各项功能。' : reason.message) }).finally(() => { clearTimeout(timeout); if (!disposed) setLoading(false) })
    return () => { disposed = true; clearTimeout(timeout); controller.abort() }
  }, [open, revision])
  if (!open) return null
  const missing = items?.filter(item => item.status === 'missing') || []
  return (
    <section className="studio-overview" aria-label="首页">
      <header className="overview-intro">
        <p className="overview-kicker">聆界</p>
        <h1>首页</h1>
        <p>从语音对话开始：听、说、打断、把任务交给助手。声音库、设计和克隆用来准备音色。文稿合成、视频配音等工具在左侧栏。</p>
        {onOpenDemos && <button type="button" className="overview-quiet" onClick={onOpenDemos}>样本与演示</button>}
      </header>

      <button type="button" className="overview-hero ui-structural-button" aria-label="开始对话" onClick={() => onOpenConversation?.()}>
        <span className="overview-card-icon"><AudioLines aria-hidden="true" /></span>
        <span className="overview-card-content">
          <span className="overview-card-title"><strong>语音对话</strong></span>
          <p>听、说、打断、任务交接。这是聆界的主能力。</p>
        </span>
        <span className="overview-hero-cta">开始对话</span>
      </button>

      <ul className="overview-daily" aria-label="准备音色">
        {DAILY.map(entry => {
          const Icon = entry.icon
          return (
            <li key={entry.id}>
              <button type="button" className="overview-daily-row ui-structural-button" aria-label={entry.action} onClick={() => onNavigate?.(entry.view)}>
                <span className="overview-card-icon"><Icon aria-hidden="true" /></span>
                <span className="overview-card-content">
                  <span className="overview-card-title"><strong>{entry.title}</strong></span>
                  <p>{entry.description}</p>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <details className="overview-check-details">
        <summary>本机与服务</summary>
        <div className="overview-readiness">
          <div>
            <p className={error ? 'overview-error' : ''}>{loading ? '正在检查已安装工具与服务配置…' : error || (items ? missing.length ? `${missing.length} 项配置待补充（含可选服务），不影响其他已配置能力。` : '依赖检查完成；已配置的模型仍需在首次使用时验证。' : '依赖状态待检查。')}</p>
            {environment?.runtimeReady === false && <p>本机运行环境尚未准备完成，可到设置查看。</p>}
          </div>
          <div className="overview-readiness-actions">
            <button className="overview-quiet" type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}>重新检查</button>
            {onOpenSettings && <button className="overview-quiet" type="button" onClick={onOpenSettings}>打开设置</button>}
          </div>
        </div>
        {items && (
          <>
            <ul>{items.map(item => <li key={item.id}><div><strong>{item.label}</strong><span className="overview-state" data-state={item.status}>{STATUS[item.status] || STATUS.unknown}</span></div><p>{item.detail}</p></li>)}</ul>
            <p>程序、模型和音色分别检查。未配置的可选能力不影响其他功能；这里不会自动下载模型或调用云端推理。</p>
          </>
        )}
      </details>
    </section>
  )
}
