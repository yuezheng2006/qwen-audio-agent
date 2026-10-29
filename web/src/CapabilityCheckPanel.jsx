import { useEffect, useState } from 'react'
import { apiUrl } from './app-paths.js'

const STATUS = { ready: '依赖已就绪', configured: '已配置', missing: '待配置', unverified: '待验证', unknown: '待检查' }

export default function CapabilityCheckPanel({ active, environment, onOpenDemos }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!active) return undefined
    const controller = new AbortController()
    let disposed = false
    const timeout = setTimeout(() => controller.abort(), 10000)
    setLoading(true)
    setError('')
    setItems(null)
    fetch(apiUrl('studio/readiness'), { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !Array.isArray(data.items)) throw new Error('暂时无法读取依赖状态，仍可进入各项功能。')
      if (!disposed) setItems(data.items)
    }).catch(reason => {
      if (!disposed) setError(reason.name === 'AbortError' ? '依赖检查超时，仍可进入各项功能。' : reason.message)
    }).finally(() => {
      clearTimeout(timeout)
      if (!disposed) setLoading(false)
    })
    return () => { disposed = true; clearTimeout(timeout); controller.abort() }
  }, [active, revision])
  if (!active && !items && !error) return null
  const missing = items?.flatMap(item => item.profiles?.length ? item.profiles : [item]).filter(item => item.status === 'missing') || []
  const summary = loading
    ? '正在检查已安装工具与服务配置…'
    : error || (items
      ? missing.length
        ? `${missing.length} 项配置待补充（含可选服务），不影响其他已配置能力。`
        : '依赖检查完成；已配置的模型仍需在首次使用时验证。'
      : '依赖状态待检查。')
  return (
    <section className="capability-check" aria-label="能力">
      <header className="capability-check-bar">
        <p className={error ? 'overview-error' : ''}>{summary}</p>
        <div className="capability-check-actions">
          <button type="button" disabled={loading} onClick={() => setRevision(value => value + 1)}>重新检查</button>
          {onOpenDemos && <button type="button" onClick={onOpenDemos}>样本与演示</button>}
        </div>
      </header>
      {environment?.runtimeReady === false && <p>本机运行环境尚未准备完成。</p>}
      {items && (
        <>
          <ul>
            {items.map(item => (
              <li key={item.id}>
                <div>
                  <strong>{item.label}</strong>
                  <span className="overview-state" data-state={item.status}>{STATUS[item.status] || STATUS.unknown}</span>
                </div>
                {item.detail && <p>{item.detail}</p>}
                {item.profiles?.length > 0 && <ul aria-label="音色合成检查">
                  {item.profiles.map(profile => <li key={profile.id}>
                    <div><strong>{profile.label}</strong><span className="overview-state" data-state={profile.status}>{STATUS[profile.status] || STATUS.unknown}</span></div>
                    <p>{profile.provider} · {profile.detail}</p>
                  </li>)}
                </ul>}
              </li>
            ))}
          </ul>
          <p>程序、模型和音色分别检查。未配置的可选能力不影响其他功能；这里不会自动下载模型或调用云端推理。</p>
        </>
      )}
    </section>
  )
}
