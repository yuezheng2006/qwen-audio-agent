import { COVERAGE_GROUPS, COVERAGE_STATUSES, coverageCounts } from './capability-matrix.js'
import './capability-matrix.css'

export default function CapabilityMatrix({ open, onBack }) {
  if (!open) return null
  const counts = coverageCounts()
  return (
    <section className="capability-matrix" aria-label="能力覆盖">
      <header className="capability-matrix-head">
        <div>
          <p className="overview-kicker">聆界 · 能力覆盖</p>
          <h1>哪些已经能用，哪些还缺</h1>
          <p>按现在代码里的入口标。演示能跑、但不是正式客户端的，算部分可用。</p>
        </div>
        <button type="button" onClick={() => onBack?.()}>返回首页</button>
      </header>
      <ol className="capability-topology" aria-label="覆盖拓扑">
        <li><strong>设备</strong><span>Mac、Windows、Linux、Android、浏览器</span></li>
        <li><strong>语音 Agent</strong><span>唤醒、对话、轮次、记忆</span></li>
        <li><strong>场景</strong><span>翻译、背后转写、播客、音乐</span></li>
      </ol>
      <p className="capability-counts" aria-label="覆盖统计">
        <span>{counts.ready} 已可用</span>
        <span>{counts.partial} 部分可用</span>
        <span>{counts.missing} 还没有</span>
      </p>
      {COVERAGE_GROUPS.map(group => (
        <section key={group.id} aria-label={group.title}>
          <h2>{group.title}</h2>
          <table>
            <thead>
              <tr>
                <th>能力</th>
                <th>状态</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map(item => (
                <tr key={item.id}>
                  <th scope="row">{item.name}</th>
                  <td><span className={`capability-status is-${item.status}`}>{COVERAGE_STATUSES[item.status]}</span></td>
                  <td>{item.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </section>
  )
}
