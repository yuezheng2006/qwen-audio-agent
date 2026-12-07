import { useMemo, useState } from 'react'

const stages = [
  { id: 'classify', title: '01 意图分类', reference: '分享材料：29 类六轮 → 30 类标签扩展', detail: '决定这句话是播控、实体点歌、标签点歌，还是不执行。', metrics: ['准确率', '误执行率', '漏执行率', 'UNKNOWN 召回'] },
  { id: 'slots', title: '02 槽位 / 实体', reference: '分享材料：歌手 / 歌名 NER 五轮、TAG 槽位', detail: '从已分类的请求里抽歌手、歌名、主题标签和动作参数。', metrics: ['整句 exact match', '歌手 F1', '歌名 F1', 'TAG exact match'] },
  { id: 'context', title: '03 上下文与多动作', reference: 'Voice Agent 扩展评测', detail: '解析指代、否定改口、多步操作、动作依赖和缺信息追问。', metrics: ['计划完全匹配', '指代正确率', '追问准确率'] },
  { id: 'retrieval', title: '04 曲库检索与回退', reference: '分享材料：Elasticsearch → 未命中 LLM', detail: '检验实体能否命中曲库，以及何时进入大模型回退。', metrics: ['曲目命中率', '误播放率', '回退率', '端到端延迟'] },
]

const examples = [
  { label: '实体点歌', text: '给我播放周杰伦的晴天', context: '当前播放：无', expected: 'SONG_REQUEST · 歌手=周杰伦 · 歌名=晴天' },
  { label: '标签点歌', text: '来点适合开车听的歌', context: '当前播放：七里香', expected: 'SONG_BY_TAG · TAG=开车' },
  { label: '否定播控', text: '请不要切到下一首', context: '当前播放：晴天', expected: 'UNKNOWN · 不执行' },
  { label: '同词不同意图', text: '帮我放童话那一首', context: '当前播放：无', expected: 'SONG_REQUEST · 歌名=童话' },
  { label: '对照主题词', text: '来点童话主题的歌', context: '当前播放：无', expected: 'SONG_BY_TAG · TAG=童话' },
  { label: '多步与指代', text: '把刚才那首加到下一首，音量小一点', context: '上一轮：七里香 · 周杰伦；当前播放：晴天', expected: '加入下一首(七里香) → 音量降低' },
]

const methods = [
  { id: 'rules', name: '规则演示基线', note: '当前原型自带规则；只用于检查交互和输出结构', status: '本地演示' },
  { id: 'agent', name: '仓库 Voice Agent', note: '按真实工具定义与对话上下文生成工具计划', status: '尚未接入' },
  { id: 'classifier', name: '分类模型实验', note: '对齐 29/30 类标签体系与固定挑战集', status: '尚未接入' },
  { id: 'ner', name: 'NER / TAG 槽位实验', note: '比较规则抽取、实体模型与标签槽位模型', status: '尚未接入' },
]

function rulePreview(text, context) {
  const s = text.trim()
  const pairs = [
    [/不要|别|没让你|撤回|不执行/u, 'UNKNOWN'],
    [/来点|适合.*听|氛围|歌单|助眠/u, 'SONG_BY_TAG'],
    [/播放|放一首|给我放|点一首/u, 'SONG_REQUEST'],
    [/暂停|切歌|静音|音量/u, 'CONTROL'],
  ]
  const intent = pairs.find(([pattern]) => pattern.test(s))?.[1] || 'UNKNOWN'
  const song = ['晴天', '七里香', '稻香', '夜曲', '童话', '青花瓷', '简单爱'].find(value => s.includes(value)) || ''
  const artist = ['周杰伦', '林俊杰', '陈奕迅', '王菲', '邓紫棋'].find(value => s.includes(value)) || ''
  const tag = intent === 'SONG_BY_TAG' ? s.match(/(?:来点|放点|适合)(.+?)(?:的歌|听的歌|氛围的歌|歌单)/u)?.[1]?.replace(/.*?(开车|爱情|童话|中秋|助眠).*/u, '$1') || '' : ''
  const actions = []
  if (/下一首/u.test(s) && intent === 'CONTROL') actions.push({ tool: 'music_next', args: {}, status: '演示解析' })
  if (/音量.*小|小一点/u.test(s)) actions.push({ tool: 'music_volume_control', args: { action: 'decrease' }, status: '演示解析' })
  if (intent === 'SONG_REQUEST' && song) actions.push({ tool: 'music_play', args: { query: [artist, song].filter(Boolean).join(' ') }, status: '演示解析' })
  if (intent === 'SONG_BY_TAG' && tag) actions.push({ tool: 'music_search', args: { query: tag }, status: '演示解析 · 不自动播放' })
  const current = context.match(/(?:当前播放|当前曲目)：?\s*([^；;]+)/u)?.[1]?.trim() || ''
  return { intent, entities: { ...(artist && { singer: artist }), ...(song && { song }), ...(tag && { tag }), ...(current && /这首|当前/u.test(s) && { context_song: current }) }, actions, clarification: intent === 'SONG_REQUEST' && !song && !artist ? '未识别到明确歌名或歌手，建议追问' : null, warning: '规则演示结果，不是模型推理或线上指标' }
}

export default function KaraokeIntentLab() {
  const [text, setText] = useState(examples[0].text)
  const [context, setContext] = useState(examples[0].context)
  const [activeExample, setActiveExample] = useState(0)
  const [stage, setStage] = useState('classify')
  const [method, setMethod] = useState('rules')
  const [dataset, setDataset] = useState('分享材料样例')
  const [showJson, setShowJson] = useState(true)
  const result = useMemo(() => rulePreview(text, context), [text, context])
  const json = JSON.stringify({ input: { text, context }, expected: examples[activeExample]?.expected || '需人工标注', baseline: result, comparison: { method: methods.find(item => item.id === method)?.name, state: method === 'rules' ? '已运行规则演示' : '模型/Agent 执行器尚未接入' } }, null, 2)
  const selectExample = (example, index) => { setText(example.text); setContext(example.context); setActiveExample(index) }

  return <main className="intent-lab">
    <header className="lab-topbar"><a className="lab-brand" href="./"><span className="brand-mark">V</span><span>VOICE AGENT <small>实验室</small></span></a><div className="lab-top-meta"><span className="live-dot" /> K 歌语义评测 <span className="version-tag">ALIGNMENT 02</span></div></header>
    <section className="lab-heading"><div className="eyebrow">KARAOKE · INTENT / SLOTS / CONTEXT / RETRIEVAL</div><h1>点歌语义对照实验</h1><p>沿用训练材料的任务拆分，逐阶段比较规则基线、Voice Agent 与模型实验；每项结果注明数据与来源。</p></section>
    <section className="alignment-banner"><b>对齐原则</b><span>29/30 类分类 → 歌手/歌名 NER 与 TAG 槽位 → 上下文计划 → 曲库检索和 LLM 回退</span><small>旧材料分数只作为参考，不混入当前测试集</small></section>
    <nav className="stage-nav" aria-label="评测阶段">{stages.map(item => <button key={item.id} className={stage === item.id ? 'active' : ''} onClick={() => setStage(item.id)}><b>{item.title}</b><small>{item.reference}</small></button>)}</nav>
    <section className="lab-grid">
      <div className="input-column">
        <article className="lab-card input-card"><div className="card-heading"><div><span className="step">01</span><h2>测试输入</h2></div><span className="subtle-tag">文本模拟 · 不调用真实播放器</span></div>
          <label className="field-label" htmlFor="dataset">数据集 / 评测口径</label><select id="dataset" value={dataset} onChange={event => setDataset(event.target.value)}><option>分享材料样例</option><option>固定挑战集（待导入）</option><option>自定义人工标注</option></select>
          <div className="example-strip"><span className="strip-label">覆盖用例</span>{examples.map((example, index) => <button key={example.label} className={activeExample === index ? 'selected' : ''} onClick={() => selectExample(example, index)}>{example.label}</button>)}</div>
          <label className="field-label" htmlFor="utterance">ASR 转写文本</label><textarea id="utterance" value={text} onChange={event => { setText(event.target.value); setActiveExample(-1) }} rows={3} placeholder="输入转写文本" />
          <label className="field-label context-label" htmlFor="context">对话 / 播放上下文</label><textarea id="context" className="context-input" value={context} onChange={event => setContext(event.target.value)} rows={2} placeholder="当前曲目、上一轮提及歌曲、待完成动作" />
          <label className="field-label context-label" htmlFor="method">待比较方案</label><select id="method" value={method} onChange={event => setMethod(event.target.value)}>{methods.map(item => <option value={item.id} key={item.id}>{item.name} · {item.status}</option>)}</select>
          <div className="prototype-note"><span>i</span><p>当前已运行的只有规则演示基线。仓库 Agent、分类模型和 NER/TAG 模型需要接入真实执行器后才能产生对比指标；此处不会伪造模型分数。</p></div>
        </article>
        <article className="lab-card checklist-card"><div className="card-heading"><div><span className="step muted-step">02</span><h2>{stages.find(item => item.id === stage)?.title} · 对齐定义</h2></div></div><p className="stage-reference">{stages.find(item => item.id === stage)?.reference}</p><p className="stage-detail">{stages.find(item => item.id === stage)?.detail}</p><div className="metric-list">{stages.find(item => item.id === stage)?.metrics.map(metric => <span key={metric}>{metric}</span>)}</div></article>
      </div>
      <div className="result-column"><article className="lab-card result-card"><div className="card-heading result-heading"><div><span className="step result-step">03</span><h2>基线结果 · {methods.find(item => item.id === method)?.name}</h2></div><button className="json-toggle" onClick={() => setShowJson(value => !value)}>{showJson ? '可读结果' : '{ } JSON'}</button></div>
        <div className="result-warning">规则演示 · 非模型实测　|　数据集：{dataset}</div>
        <div className="result-section"><div className="section-title"><span>分类预测</span><span>仅基线</span></div><div className="prediction"><small>预期样例</small><b>{examples[activeExample]?.expected || '待人工标注'}</b></div><div className="prediction predicted"><small>规则输出</small><b>{result.intent}</b></div></div>
        <div className="result-section"><div className="section-title"><span>实体 / 槽位</span><span>{Object.keys(result.entities).length} 项</span></div>{Object.entries(result.entities).length ? <div className="entity-list">{Object.entries(result.entities).map(([key, value]) => <div className="entity-pill" key={key}><small>{key}</small><b>{value}</b></div>)}</div> : <p className="empty-result">没有抽取到实体或槽位</p>}</div>
        <div className="result-section action-section"><div className="section-title"><span>工具计划预览</span><span>{result.actions.length} 步 · 不执行</span></div>{result.actions.length ? result.actions.map((action, i) => <div className="action-row" key={`${action.tool}-${i}`}><div className="action-number">0{i + 1}</div><div className="action-body"><div className="action-main"><b>{action.tool}</b></div><code>{JSON.stringify(action.args)}</code><p>{action.status}</p></div><span className="action-ready">仅预览</span></div>) : <p className="empty-result">当前规则基线未生成可执行工具调用</p>}</div>
        {result.clarification && <div className="clarify-box"><span>?</span><div><b>建议澄清</b><p>{result.clarification}</p></div></div>}
        {showJson && <div className="json-panel"><pre>{json}</pre><button className="copy-button" onClick={() => navigator.clipboard?.writeText(json)}>复制 JSON</button></div>}
      </article><div className="result-footnote">评测计划：固定挑战集 + 分类别错误分析 + P50/P95 延迟；模型结果接入后才显示分数。</div></div>
    </section>
    <footer className="lab-footer"><span>qwen-audio-agent · K 歌语义实验</span><span>独立测试台 · 只预览，不触发真实点歌</span></footer>
  </main>
}
