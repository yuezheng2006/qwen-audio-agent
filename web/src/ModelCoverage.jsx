import { useState } from 'react'
import coverage from '../../config/local-models/reference-coverage.json'
const families = { index_tts2: 'IndexTTS', voxcpm2: 'VoxCPM2', omnivoice: 'OmniVoice', qwen3_tts: 'Qwen3-TTS', breeze_tts: 'Breeze TTS', kokoro_tts: 'Kokoro', ace_step: 'ACE-Step', yue2: 'YuE2', soundfont: 'SoundFont' }
export default function ModelCoverage({ query = '' }) {
  const [task, setTask] = useState('all')
  const models = coverage.models.filter(item => (task === 'all' || item.task === task) && [item.name, item.id, item.family, item.precision].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <details className="model-coverage" key={Boolean(query.trim()) ? 'search' : 'browse'} open={query.trim() ? true : undefined}>
    <summary>完整型号与支持范围 · {models.length} / {coverage.models.length} 个变体</summary>
    <p>21 个语音变体已接入安装与推理流程；其余 17 个已列入清单，尚不能在聆界直接安装运行。音源文件用于编曲，不属于语音模型。</p>
    <div className="catalogue-filters" role="group" aria-label="模型用途">{[['all', '全部'], ['tts', '语音'], ['music', '音乐'], ['soundfont', '编曲音源']].map(([id, name]) => <button key={id} type="button" aria-pressed={task === id} onClick={() => setTask(id)}>{name}</button>)}</div>
    <div className="model-coverage-table"><table><thead><tr><th>模型</th><th>精度</th><th>体积</th><th>聆界支持状态</th></tr></thead><tbody>{models.map(item => <tr key={item.id}><td>{item.name || families[item.family]}<small>{item.id}</small></td><td>{item.precision}</td><td>{(item.size / 1e9).toFixed(2)} GB</td><td>{item.integration === 'integrated' ? '已接入 · 安装状态见下方' : '待接入运行时'}</td></tr>)}</tbody></table></div>
  </details>
}
