/** Rebuild the review artifacts from the evidence-backed, dated capability snapshot. */
import { readFile, writeFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url))
const source = resolve(root, 'docs/research/data/voicestudio-capabilities-2026-10-12.json')
const data = JSON.parse(await readFile(source, 'utf8'))
const output = resolve(root, 'docs/research/voicestudio-capability-map-2026-10-12.zh')
const ids = new Set()
for (const row of data.rows) {
  if (ids.has(row.id) || !row.upstreamFiles.length || !row.localFiles.length || !row.acceptance) throw new Error(`Incomplete row ${row.id}`)
  ids.add(row.id)
  for (const file of row.localFiles) await access(resolve(root, file))
  for (const file of row.upstreamFiles) if (!data.upstreamEvidenceHashes[file]) throw new Error(`Missing pinned evidence: ${file}`)
}
const counts = key => Object.fromEntries([...new Set(data.rows.map(row => row[key]))].map(value => [value, data.rows.filter(row => row[key] === value).length]))
const upstream = file => `${data.repository}/blob/${data.commit}/${file}`
const local = file => `../../${file}`
const md = value => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ')
const refs = row => [...row.upstreamFiles.map(file => `[VS: ${file.split('/').at(-1)}](${upstream(file)})`), ...row.localFiles.map(file => `[本仓: ${file.split('/').at(-1)}](${local(file)})`)].join(' · ')
const sections = []
sections.push(`# VoiceStudio × 聆界：能力差异图谱（${data.asOf}）

[交互图谱](voicestudio-capability-map-2026-10-12.zh.html) · [可维护数据](data/voicestudio-capabilities-2026-10-12.json)

## 当前结论

VoiceStudio 在“本地制作完整流程”上更成熟：参考转写、批量与恢复、说话人分离、发音词典、生成质量定位、MCP/OpenAI兼容接口的实现更完整。聆界有本地 Omni 听写、Smart Turn、自定义 KWS、长期记忆与跨端 Agent 的可用组成部分，但尚无同条件 A/B 数据证明交集部分已经更强。

本图谱逐项核对 **${data.rows.length} 项能力、${data.engines.length} 个上游注册引擎**。分类数是审计条目数，不是功能覆盖率或胜率：${Object.entries(counts('relation')).map(([k,v])=>`${k} ${v}`).join('；')}。“上游更完整”也包含本仓局部接入的交集缺口；分类按主要差异分组，不是严格集合数量。各行状态不能跨模型、平台或工作流泛化。

## 固定基线与可复核性

- 上游：[${data.commit}](${data.repository}/commit/${data.commit})；提交时间 ${data.commitTime}；相比上次 ${data.previousCommit.slice(0,8)} 新增 ${data.newCommits} 个提交。
- 已下载 ${data.sourceFilesVerified} 个核心源码/配置文件（backend、electron/src、config及关键文档），全部核对固定 Git tree 的 blob SHA。不是所有图片、子模块和构建资源的完整克隆。缓存：\`${data.sourceCache}\`。
- [拉取文件清单及哈希](../../output/qa/2026-10-12/voicestudio/upstream-source-manifest.json)。ghgrab 批量下载未完成，改用 GitHub 官方 blob API 下载并校验；没有执行上游代码或安装上游应用。
- 本仓 HEAD：\`${data.localHead}\`，**含未提交改动**；数据文件记录每个本仓证据文件的 SHA-256。
- VoiceStudio 全部状态仅为源码证据，不冒充本机实测。“待补齐/未见”限定本次核对的安装目录、执行器、服务及 GUI 链路；不是对整个生态的绝对断言。
- 没有复制 VoiceStudio AGPL 实现。本轮克隆输入检查为本仓独立实现；新接口和产品流程可参考，不能直接复制外部实现。

## 必须更新的旧认识

1. 最新 OSS 已移除远程 Worker、远程计算设备和 GPU 共享，迁往 Pro；这不等于移除了远程 API 连接。[变更记录](${upstream('CHANGELOG.md')})
2. VoiceStudio 已有电话 Agent、ASR→LLM→TTS、barge-in 和缓冲清理；“有 VoiceAgent”不是我们的独有优势。[电话 Agent](${upstream('backend/services/telephony/agent.py')})
3. VoiceStudio 的本地引擎、批处理、质量检查是实际服务/GUI 路径；我们的模型指南和字段不能自动标成同等级能力。
4. Omni 原生 ASR 目前只接专业听写，不应宣称已覆盖长视频转录、克隆参考转写和所有级联对话。

## 改进依赖图（不是当前调用架构）

\`\`\`mermaid
flowchart LR
  A[任务内就绪与修复 F01–F05] --> B[克隆完整闭环 C01–C05]
  A --> C[ASR统一与热词 A01–A04]
  C --> B
  B --> D[TTS与生成质检 T01–T06]
  D --> E[持久项目与失败块恢复 P01–P04]
  E --> F[配音与批量生产 P05–P08]
  D --> G[HTTP与MCP同一执行器 I01–I04]
  C --> H[真实轮次与打断基准 R01–R05]
  D --> H
\`\`\`

## 证据等级

- **待补齐/候选**：只有想法、目录、字段或局部适配，不代表完整流程可用。
- **代码接入/部分接入**：核对了执行器和入口；未推断实际效果或全平台可用。
- **部分实测**：本仓有具体音频/设备/打包场景的既有证据，范围受限。
- **本轮补强**：此次已改动并测试的范围；不自动成为“整体胜过对手”的证据。
- **同条件胜出**：本报告没有任何一项达到此等级。
`)
for (const domain of Object.keys(counts('domain'))) {
 sections.push(`## ${domain}\n\n| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |\n|---|---|---|---|---|`)
 for (const r of data.rows.filter(row=>row.domain===domain)) sections.push(`| ${r.id} ${r.title}<br>**${r.relation} · ${r.priority}** | ${md(r.upstream)} | **${r.ourState}**：${md(r.ours)} | ${md(r.gap)} | ${md(r.acceptance)} |`)
  sections.push('\n' + data.rows.filter(row => row.domain === domain).map(r => `${r.id} 证据：${refs(r)}`).join('\n\n') + '\n')
}
sections.push(`## 引擎逐项映射\n\n以源码注册表而非宣传页计数：${data.engines.filter(e=>e.kind==='TTS').length} 个 TTS、${data.engines.filter(e=>e.kind==='ASR').length} 个 ASR（包括隔离执行器变体）。同模型家族≠同量化、同执行器、同质量；不以引擎数量作为优越性指标。\n\n| 类型 | 上游引擎 | 本仓对应状态 | 明确边界 |\n|---|---|---|---|`)
for (const e of data.engines) sections.push(`| ${e.kind} | [${e.id}](${upstream(e.upstreamFile)}#L${e.upstreamLine}) | ${e.status} | ${e.description} [本仓证据](${local(e.localFile)}) |`)
sections.push('\n本仓其他路径：\n')
for (const e of data.additionalLocalEngines) sections.push(`- **${e.id}**：${e.state}。[证据](${local(e.file)})`)
sections.push(`
## 把“交集更强”变成可验收目标

以下是目标，尚未达成，不承诺预设的胜出结论。每项都使用固定音频/文稿、相同机器和离线/在线边界，记录冷启动与热启动，至少 5 次重复，报告 p50/p95、成功率、峰值内存和失败恢复结果。

| 验收面 | 超越目标 | 证据要求 |
|---|---|---|
| 首次成功与操作数 | 同任务必要操作数比 VoiceStudio 少至少 1 步，且默认路径不损失控制能力 | 两产品同条件屏幕录制；下载/许可/输入单独计时 |
| 克隆可用性 | 同参考音频双盲偏好胜率95%置信区间下界>50%，同时CER不劣于对手 | 10位获授权说话人、中英各20句，随机顺序；相似度/自然度/可懂度分开 |
| 术语听写 | 专业词错误率更低，数字和否定不被“润色”改坏 | 固定中英混说、数字、否定、噪声子集；人审真值，失败原文可恢复 |
| 响应与资源 | 在可懂度不退步前提下，热启动p95降低≥20%或峰值内存降低≥20% | 相同模型优先；换模型的结果单列，不能归因于执行器 |
| 韧性 | 断网、取消、模型缺失、进程退出后恢复成功率100%（固定20例） | 输入保留、无重复输出、无孤儿进程；不能只测HTTP200 |
| 制作效率 | 修改一句只重做该句，重启后成功块全部复用 | 项目manifest、音频内容hash与操作录像 |
| 轮次与打断 | 降低未说完抢话率，同时不明显增加说完后的等待 | finished/unfinished/wait分别报告；外部JEV统计不能替代本系统测试 |

### 实施顺序

1. **P0-A 克隆完整闭环**：本轮已完成 C02 信号检查与换样本；接下来把 Omni 参考转写接到同一入口，再贯通试听→保存→回原稿。先验证中文克隆，不先堆模型。
2. **P0-B 就绪与真实能力**：统一任务 readiness，纳入 Omni；严格区分安装、可启动、真实推理验证。
3. **P0-C 项目与队列恢复**：持久化媒体任务与制作manifest，再做批量；先解决重启丢状态。
4. **P1 制作质量**：输出质量定位、失败片段重做、发音词典、说话人分离与配音QC。
5. **P1 接口一致性**：同执行器导出 HTTP/MCP/OpenAI兼容层；禁止各入口独立造一套模型管理。
6. **持续基准**：达到验收门槛才标“同条件胜出”；当前一律留为待比测。

## 本轮落地与验证边界

- 克隆前自动在浏览器/客户端解码PCM，检查静音、低电平、削波与无效数据；不调用模型，不上传样本。
- 静音/损坏不能提交；低音量和削波为建议，用户可试听后决定。新增“更换音频”，不必误走重新录音。
- 上传上限与5MB克隆合同对齐；检查≤120秒样本，实际提交仍遵守provider时长范围。
- 单元测试4项；克隆/设计/播放/失败重试浏览器回归11项通过，包括真实PCM检查。
- 不判断多人、背景音乐、声纹一致性或相似度；未用这项改动宣称克隆音质胜出。直接API调用不受GUI检查约束，服务端统一预检仍是下一步。
- [验证记录](../../output/qa/2026-10-12/voicestudio/README.md)。本次上游没有运行，新增克隆流程测试也没有向云服务提交真人音频。
`)
await writeFile(`${output}.md`, sections.join('\n'))
const payload = JSON.stringify(data).replaceAll('<', '\\u003c')
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VoiceStudio × 聆界 · 能力差异图谱</title><style>
:root{color-scheme:light;--ink:#192c37;--muted:#526873;--line:#cfdbdf;--paper:#f3f6f6;--blue:#075985}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.65 system-ui,-apple-system,sans-serif}main{max-width:1360px;margin:auto;padding:40px 28px}h1{font-size:clamp(28px,4vw,48px);line-height:1.2;letter-spacing:-.04em;margin:12px 0}h2{font-size:22px}h3{font-size:18px;margin:0}.kicker{color:var(--blue);font-weight:700;letter-spacing:.12em}.lede{max-width:900px;color:var(--muted)}a{color:var(--blue)}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:28px 0}.stat,.card,.note{background:white;border:1px solid var(--line);border-radius:14px;padding:20px}.stat strong{font-size:30px;display:block}.stat span{color:var(--muted);font-size:13px}.map{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.map button{border:1px solid var(--line);border-radius:9px;padding:10px 14px;background:white;cursor:pointer}.map button[aria-pressed=true]{background:var(--ink);color:white}button,input,select{font:inherit}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #0284c7;outline-offset:3px}.toolbar{display:flex;flex-wrap:wrap;gap:10px;padding:16px 0;position:sticky;top:0;background:var(--paper);z-index:2}.toolbar input{flex:1;min-width:200px}.toolbar input,.toolbar select{border:1px solid var(--line);border-radius:8px;padding:10px;background:white;color:var(--ink)}.card{margin:14px 0}.card-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap}.tag{font-size:12px;background:#e9f0f3;border-radius:5px;padding:3px 7px}.columns{display:grid;grid-template-columns:1fr 1fr 1fr;gap:22px;margin-top:16px}.columns p{margin:6px 0}.label{font-size:12px;letter-spacing:.05em;color:var(--muted);font-weight:700}.target{background:#edf5f2;padding:12px;border-radius:8px;margin:16px 0 0}.muted{color:var(--muted);font-size:13px}details{margin-top:12px}summary{cursor:pointer}details a{display:inline-block;font-size:12px;margin:4px 12px 4px 0;overflow-wrap:anywhere}.notice{border-left:4px solid #b87825;padding:12px 16px;background:#fff9ee}.tabs{display:flex;gap:8px;margin:24px 0 0}.tabs button{padding:9px 18px;border:1px solid var(--line);border-radius:8px;background:white;cursor:pointer}.tabs button[aria-selected=true]{background:var(--blue);color:white}.table-wrap{overflow:auto}table{border-collapse:collapse;width:100%;background:white}td,th{text-align:left;padding:14px;border-bottom:1px solid var(--line);vertical-align:top}td{min-width:160px}footer{margin:30px 0;color:var(--muted)}[hidden]{display:none!important}@media(max-width:760px){main{padding:22px 16px}.stats{grid-template-columns:repeat(2,1fr)}.columns{grid-template-columns:1fr;gap:12px}.toolbar{position:static}.stat{padding:14px}.stat strong{font-size:25px}}
</style><main><div class="kicker">SOURCE AUDIT / 2026.10.12</div><h1>VoiceStudio × 聆界<br>把交集做得更强</h1><p class="lede">逐项对照可执行路径、GUI 和验证证据。VoiceStudio 的本地制作闭环更完整；我们的实时 Agent 能力有扩展空间，但目前没有同条件胜出的证据。</p><p class="muted">上游固定提交 <a href="${data.repository}/commit/${data.commit}" target="_blank" rel="noreferrer">${data.commit.slice(0,8)}</a> · 较上次 +47 commits · 1,256 个源码文件校验 · <a href="voicestudio-capability-map-2026-10-12.zh.md">完整报告</a> · <a href="data/voicestudio-capabilities-2026-10-12.json">原始数据</a></p><div class="stats"><div class="stat"><strong>${data.rows.length}</strong><span>逐项能力核对</span></div><div class="stat"><strong>${data.engines.length}</strong><span>上游注册引擎映射</span></div><div class="stat"><strong>1</strong><span>本轮补强：克隆样本检查</span></div><div class="stat"><strong>0</strong><span>已证明同条件胜出的项目</span></div></div><div class="notice">上游仅核对源码，未运行；状态不代表音质或性能排名。最新 OSS 已移出远程 Worker。引擎数量、模型目录和界面入口均不等于完整可用。</div><h2>按工作流程检查差异</h2><div id="domains" class="map" aria-label="能力域筛选"></div><div class="note"><strong>先打通，再比较</strong><p>任务内就绪 → 克隆样本检查与自动转写 → 试听、保存、回原稿 → 持久队列 → 生成质量与局部重做</p><span class="muted">这是改进依赖顺序，不是当前调用架构。评价标准：操作数、成功率、质量、p95延迟、内存与失败恢复。</span></div><div class="tabs" role="tablist"><button id="capTab" role="tab" aria-selected="true">能力差异</button><button id="engineTab" role="tab" aria-selected="false">引擎逐项对应</button></div><section id="capabilities"><div class="toolbar"><input id="search" aria-label="搜索能力差异" placeholder="搜索克隆、恢复、Omni、说话人…"><select id="relation" aria-label="差异类别"><option value="">全部类别</option></select><select id="priority" aria-label="优先级"><option value="">全部优先级</option><option>P0</option><option>P1</option><option>P2</option></select></div><p id="count" role="status" class="muted"></p><div id="cards"></div></section><section id="engines" hidden><p>同模型家族 ≠ 同量化/执行器/质量。只有真实推理和协议验证后，才能将某个模型标为可用。</p><div class="table-wrap"><table><thead><tr><th>上游引擎</th><th>对应状态</th><th>本仓路径与边界</th></tr></thead><tbody id="engineRows"></tbody></table></div></section><footer>证据截至 2026-10-12。可维护 JSON 记录固定上游 Git blob 与本仓文件 SHA-256；本仓包含未提交改动。<br>本轮克隆检查：静音/损坏阻断、低电平/削波提示、直接换样本；它不是声纹或相似度判断。</footer></main><script id="snapshot" type="application/json">${payload}</script><script>
const data=JSON.parse(document.getElementById('snapshot').textContent);let domain='';const byId=id=>document.getElementById(id);const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const external=p=>data.repository+'/blob/'+data.commit+'/'+p;
for(const value of [...new Set(data.rows.map(r=>r.relation))]){const o=document.createElement('option');o.value=value;o.textContent=value;byId('relation').append(o)}
for(const name of ['',...new Set(data.rows.map(r=>r.domain))]){const b=document.createElement('button');b.textContent=name||'全部能力';b.dataset.domain=name;b.setAttribute('aria-pressed',String(!name));b.onclick=()=>{domain=name;for(const el of byId('domains').children)el.setAttribute('aria-pressed',String(el.dataset.domain===name));render()};byId('domains').append(b)}
function render(){const q=byId('search').value.trim().toLowerCase(),relation=byId('relation').value,priority=byId('priority').value;const rows=data.rows.filter(r=>(!domain||r.domain===domain)&&(!relation||r.relation===relation)&&(!priority||r.priority===priority)&&(!q||JSON.stringify(r).toLowerCase().includes(q)));byId('count').textContent='显示 '+rows.length+' / '+data.rows.length+' 项 · 所有对比胜出结论均待实测';byId('cards').innerHTML=rows.map(r=>'<article class="card"><div class="card-head"><h3>'+esc(r.id+' · '+r.title)+'</h3><span class="tag">'+esc(r.relation+' / '+r.priority)+'</span></div><div class="columns"><div><div class="label">VOICESTUDIO / 源码证据</div><p>'+esc(r.upstream)+'</p></div><div><div class="label">聆界 / '+esc(r.ourState)+'</div><p>'+esc(r.ours)+'</p></div><div><div class="label">差异与边界</div><p>'+esc(r.gap)+'</p></div></div><p class="target"><b>验收目标</b> · '+esc(r.acceptance)+'</p><details><summary>查看双方源码证据</summary>'+r.upstreamFiles.map(p=>'<a target="_blank" rel="noreferrer" href="'+external(p)+'">VS · '+esc(p)+'</a>').join('')+r.localFiles.map(p=>'<a href="../../'+p+'">本仓 · '+esc(p)+'</a>').join('')+'</details></article>').join('')||'<p>没有匹配项，请调整筛选。</p>'}
for(const id of ['search','relation','priority'])byId(id).addEventListener('input',render);
byId('engineRows').innerHTML=data.engines.map(e=>'<tr><td><span class="tag">'+e.kind+'</span> <a href="'+external(e.upstreamFile)+'#L'+e.upstreamLine+'" target="_blank" rel="noreferrer">'+esc(e.id)+'</a></td><td>'+esc(e.status)+'</td><td>'+esc(e.description)+' <a href="../../'+e.localFile+'">本仓证据</a></td></tr>').join('');
function tab(engine){byId('engines').hidden=!engine;byId('capabilities').hidden=engine;byId('capTab').setAttribute('aria-selected',String(!engine));byId('engineTab').setAttribute('aria-selected',String(engine))}byId('engineTab').onclick=()=>tab(true);byId('capTab').onclick=()=>tab(false);render();
</script></html>`
await writeFile(`${output}.html`, html)
console.log(JSON.stringify({ capabilities: data.rows.length, engines: data.engines.length, relations: counts('relation'), priorities: counts('priority'), outputs: [`${output}.md`, `${output}.html`] }, null, 2))
