import { transcriptionComparison } from '../../shared/transcription-stability.mjs'

export default function TranscriptionComparison() {
  const lanes = transcriptionComparison()
  return (
    <section className="transcription-comparison" aria-label="转写方案对比">
      <h2>现在用哪条转写</h2>
      <p>按用途分开。没有一条模型同时包下对话、短输入和长文件。</p>
      <ol>
        {lanes.map(lane => (
          <li key={lane.id}>
            <span>{lane.verdict}</span>
            <strong>{lane.name}</strong>
            <code>{lane.pick}</code>
            <small>{lane.why}{lane.held}</small>
          </li>
        ))}
      </ol>
    </section>
  )
}
