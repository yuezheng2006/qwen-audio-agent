import './model-settings.css'
import ModelCoverage from './ModelCoverage.jsx'
import { useEffect, useState } from 'react'
import { apiUrl } from './app-paths.js'
import { MODEL_SCENARIOS, selectModels } from './model-selection-guide.js'
import { SPEECH_MODEL_CATALOG, modelReadiness } from './speech-model-catalog.js'
import LocalModelPanel from './LocalModelPanel.jsx'
import {
  readVoiceCapabilities,
  voiceCapabilityStateLabel,
  voiceCapabilityVerificationLabel,
} from './voice-capabilities.js'

async function readHealth() {
  const response = await fetch(apiUrl('health'), { cache: 'no-store' })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`)
  return payload
}

function availabilityLabel(value) {
  return value ? '已配置' : '未配置'
}

const PROVIDER_LABELS = {
  cascade: ['级联语音', '本机串联识别、理解与合成'],
  realtime: ['实时语音', '端到端实时语音对话'],
  dashscope: ['通义语音（阿里云）', '云端中文语音服务'],
  minimax: ['MiniMax 语音', '云端语音合成与克隆'],
  fish: ['Fish Audio', '云端语音合成与克隆'],
  listenhub: ['ListenHub', '云端语音合成'],
}

function providerLabel(key, fallback) {
  if (fallback && fallback !== key && fallback !== 'dashscope' && fallback !== 'cascade') return [fallback, PROVIDER_LABELS[key]?.[1] || '语音服务']
  return PROVIDER_LABELS[key] || [fallback || key || '未命名服务', '语音服务']
}

export default function ModelCataloguePanel({ showHeading = true, environment, connect = true }) {
  const [section, setSection] = useState('local')
  const [scenario, setScenario] = useState('all')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [health, setHealth] = useState(null)
  const [foundations, setFoundations] = useState([])
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const refresh = async () => {
    setRefreshing(true)
    setError('')
    try {
      const [nextHealth, nextFoundations] = await Promise.all([
        readHealth(),
        readVoiceCapabilities().catch(() => []),
      ])
      setHealth(nextHealth)
      setFoundations(nextFoundations)
    } catch (reason) {
      setError(reason?.message || '模型目录暂时不可用。')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => { if (connect) refresh() }, [connect])

  const models = selectModels(SPEECH_MODEL_CATALOG, { category, scenario, query })
  const providers = Array.isArray(health?.realtimeProviders)
    ? health.realtimeProviders
    : []
  const capabilities = Array.isArray(health?.capabilities)
    ? health.capabilities
    : []

  const matchesQuery = value => JSON.stringify(value).toLowerCase().includes(query.trim().toLowerCase())
  const shownProviders = providers.filter(provider => matchesQuery([provider.key, provider.label, provider.model]))
  const shownFoundations = foundations.filter(matchesQuery)
  const shownCapabilities = capabilities.filter(matchesQuery)

  return (
    <div className="voice-studio-body model-catalogue">
      {showHeading && <div className="catalogue-heading">
        <div>
          <p>查看语音引擎的配置状态、模型信息与服务能力。</p>
        </div>
        <button type="button" className="catalogue-refresh" disabled={refreshing} onClick={refresh}>
          {refreshing ? '刷新中…' : '刷新'}
        </button>
      </div>}

      {error && <p className="settings-error">{error}</p>}

      <div className="model-settings-toolbar">
        <nav className="model-settings-sections" aria-label="模型配置分类">
          {[['local', '本地模型'], ['services', '服务状态'], ['reference', '模型参考']].map(([id, label]) => (
            <button className="ui-structural-button" type="button" key={id} aria-pressed={section === id} onClick={() => { setSection(id); setQuery('') }}>{label}</button>
          ))}
        </nav>
        <label className="model-settings-search">
          <span className="model-settings-search-symbol" aria-hidden="true">⌕</span>
          <input type="search" aria-label="搜索当前模型分类" placeholder={section === 'local' ? '搜索本地模型…' : section === 'reference' ? '搜索模型、场景…' : '搜索服务与能力…'} value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      <div hidden={section !== 'local'} className="model-settings-view"><LocalModelPanel query={query} /></div>
      {section === 'services' && <div className="model-settings-view">
        <div className="model-settings-intro"><div><h3>服务与能力</h3><p>查看连接状态，配置不等于效果已验证。</p></div><button type="button" disabled={refreshing} onClick={refresh}>{refreshing ? '刷新中…' : '刷新状态'}</button></div>
      <section className="catalogue-panel">
        <header className="catalogue-panel-header">
          <strong>语音引擎配置</strong>
          <span className={health?.ok ? 'catalogue-status ready' : 'catalogue-status'}>
            {refreshing && !health ? '正在连接…' : error ? '状态获取失败' : health?.ok ? '● 服务在线' : '○ 服务离线'}
          </span>
        </header>
        <div className="catalogue-matrix-head">
          <span>引擎</span><span>配置状态</span><span>模型</span><span>用途</span>
        </div>
        <div className="catalogue-engine-list">
          {shownProviders.map(provider => (
            <article className="catalogue-engine-row" key={provider.key}>
              <div>
                <strong>{providerLabel(provider.key, provider.label)[0]}</strong>
                <small>{providerLabel(provider.key, provider.label)[1]} · {provider.key}</small>
              </div>
              <span className={`catalogue-badge ${provider.configured ? 'available' : ''}`}>
                {availabilityLabel(provider.configured)}
              </span>
              <code><span className="catalogue-cell-label">模型：</span>{provider.model || '未指定模型'}</code>
              <span className="catalogue-role"><span className="catalogue-cell-label">用途：</span>{provider.key === 'cascade' ? '级联语音' : '实时对话'}</span>
            </article>
          ))}
          {!shownProviders.length && <p className="catalogue-empty">{query ? '没有匹配的语音引擎。' : '暂无已注册的实时语音引擎。'}</p>}
        </div>
      </section>

      <section className="catalogue-panel">
        <header className="catalogue-panel-header">
          <strong>语音能力</strong>
          <span>{foundations.length} 项能力</span>
        </header>
        <p className="environment-note">统一显示能力是否支持、已接入、已配置和已实测；配置存在不等于真实音频链路已经通过。</p>
        <div className="catalogue-model-grid">
          {shownFoundations.map(capability => (
            <article className="catalogue-model-card" key={capability.id}>
              <div className="catalogue-model-meta">
                {(capability.terms || []).map(term => <span key={term}>{term}</span>)}
                <span>{voiceCapabilityStateLabel(capability)}</span>
              </div>
              <strong>{capability.label}</strong>
              <code>{capability.provider || '未指定实现'}</code>
              <p>{capability.summary}</p>
              {voiceCapabilityVerificationLabel(capability) && (
                <small>{voiceCapabilityVerificationLabel(capability)}</small>
              )}
              <small>{capability.limitation}</small>
            </article>
          ))}
          {!shownFoundations.length && <p className="catalogue-empty">{query ? '没有匹配的语音能力。' : refreshing ? '正在加载基础语音能力…' : '当前 Gateway 尚未返回基础语音能力。'}</p>}
        </div>
      </section>

      <section className="catalogue-panel catalogue-capabilities">
        <header className="catalogue-panel-header">
          <strong>服务能力</strong>
          <span>{capabilities.length} 项能力</span>
        </header>
        <div className="catalogue-capability-list">
          {!shownCapabilities.length && <p className="catalogue-empty">{query ? '没有匹配的服务能力。' : refreshing ? '正在加载服务能力…' : '暂未返回服务能力。'}</p>}
          {shownCapabilities.map(capability => <code key={capability}>{capability}</code>)}
        </div>
      </section>      </div>}
      {section === 'reference' && <div className="model-settings-view">
      <section className="catalogue-panel">
        <header className="catalogue-panel-header">
          <strong>模型参考</strong>
          <span>{models.length} 项</span>
        </header>
        <div className="catalogue-filters" role="group" aria-label="模型类别">
          {[['all', '全部'], ['asr', '语音识别 ASR'], ['diarization', '说话人分离'], ['realtime', '实时对话 / 双工'], ['tts', '语音合成 TTS'], ['music', '歌曲创作'], ['llm', '语言模型 LLM'], ['audio', '统一音频'], ['memory', '记忆系统'], ['workflow', '制作流程']].map(([id, label]) => <button type="button" key={id} aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}
        </div>
        <div className="catalogue-selection-controls">
          <label className="voice-field"><span>按场景选型</span><select value={scenario} onChange={event => setScenario(event.target.value)}>{MODEL_SCENARIOS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>

        </div>
        <p className="environment-note">场景筛选包括已接入和待评估方案，不代表现在就能使用。流式、全双工与整段返回分开核对；模型规模不等于运行内存。</p>
        <p className="environment-note">接入状态与运行状态分开显示。已接入不代表已安装模型；本地大模型需要准备对应服务。</p>
        {(category === 'all' || category === 'realtime') && <p className="catalogue-duplex-note">双工能力：实时音频、轮次检测和打断不等同于已验证的全双工。目前目录尚无完成全双工验证的条目。</p>}
        <div className="catalogue-model-grid">
          {!models.length && <div className="catalogue-empty"><p>没有同时符合当前分类、场景和搜索条件的条目。</p><button type="button" onClick={() => { setCategory('all'); setScenario('all'); setQuery('') }}>清除筛选</button></div>}
          {models.map(model => (
            <article className="catalogue-model-card" key={model.id}>
              <div className="catalogue-model-meta"><span>{model.deploymentLabel || (model.local ? '本地候选' : '云端')}</span><span>{model.integrated ? '已接入' : '调研候选'}</span>{(model.sizeLabel || model.sizeB) && <span>{model.sizeLabel || `${model.sizeB}B 参数`}</span>}</div>
              <strong>{model.name}</strong>
              {model.model && <code>{model.model}</code>}
              <p>{model.detail}</p>
              {model.note && <p>{model.note}</p>}
              <div className="catalogue-use-tags">{(model.scenarios || []).map(id => <span key={id}>{MODEL_SCENARIOS.find(entry => entry[0] === id)?.[1]}</span>)}</div>
              <details className="catalogue-model-details"><summary>选型依据与限制</summary>
                <dl>{[['实时性', model.realtime], ['部署条件', model.deployment], ['方言能力', model.dialect], ['注意事项', model.limitation], ['参数口径', model.parameterNotes], ['许可', model.license], ['证据状态', model.evidence]].map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
                {model.variants?.length > 0 && <div className="catalogue-variants"><strong>型号 / 部署变体（合并展示）</strong>{model.variants.map(([label, id]) => <div key={id}><span>{label}</span><code>{id}</code></div>)}</div>}
                {model.source && <p className="catalogue-source">资料来源：<code>{model.source}</code></p>}
              </details>
              <small>{model.usage || ({ asr: '职责：语音转文字', diarization: '职责：标注谁在什么时候说话', tts: '职责：文字转语音', llm: '职责：文本推理与工具调用', realtime: '职责：音频理解与对话', audio: '职责：语音识别 / 合成', memory: '职责：记忆检索', workflow: '职责：制作流程' })[model.category]}</small>
              <span className={`catalogue-badge${model.provider === 'macos-say' && environment?.localSpeech ? ' available' : ''}`}>{modelReadiness(model, environment)}</span>
            </article>
          ))}
        </div>
      </section>

        <ModelCoverage query={query} />
      </div>}

    </div>
  )
}
