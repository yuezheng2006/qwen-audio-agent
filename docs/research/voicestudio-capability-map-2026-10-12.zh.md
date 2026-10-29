# VoiceStudio × 聆界：能力差异图谱（2026-10-12）

[交互图谱](voicestudio-capability-map-2026-10-12.zh.html) · [可维护数据](data/voicestudio-capabilities-2026-10-12.json)

## 当前结论

VoiceStudio 在“本地制作完整流程”上更成熟：参考转写、批量与恢复、说话人分离、发音词典、生成质量定位、MCP/OpenAI兼容接口的实现更完整。聆界有本地 Omni 听写、Smart Turn、自定义 KWS、长期记忆与跨端 Agent 的可用组成部分，但尚无同条件 A/B 数据证明交集部分已经更强。

本图谱逐项核对 **52 项能力、28 个上游注册引擎**。分类数是审计条目数，不是功能覆盖率或胜率：交集 31；上游更完整 16；本仓扩展 4；已移出上游OSS 1。“上游更完整”也包含本仓局部接入的交集缺口；分类按主要差异分组，不是严格集合数量。各行状态不能跨模型、平台或工作流泛化。

## 固定基线与可复核性

- 上游：[7703ca66da77b8d130e6d1d3b2e67d979fa5a77f](https://github.com/debpalash/VoiceStudio/commit/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f)；提交时间 2026-10-12T01:16:20Z；相比上次 06c6e077 新增 47 个提交。
- 已下载 1256 个核心源码/配置文件（backend、electron/src、config及关键文档），全部核对固定 Git tree 的 blob SHA。不是所有图片、子模块和构建资源的完整克隆。缓存：`/tmp/lingora-voicestudio-2026-10-12/source`。
- [拉取文件清单及哈希](../../output/qa/2026-10-12/voicestudio/upstream-source-manifest.json)。ghgrab 批量下载未完成，改用 GitHub 官方 blob API 下载并校验；没有执行上游代码或安装上游应用。
- 本仓 HEAD：`4f52ef740d38aaf55dc1cb9326e6971c064b0168`，**含未提交改动**；数据文件记录每个本仓证据文件的 SHA-256。
- VoiceStudio 全部状态仅为源码证据，不冒充本机实测。“待补齐/未见”限定本次核对的安装目录、执行器、服务及 GUI 链路；不是对整个生态的绝对断言。
- 没有复制 VoiceStudio AGPL 实现。本轮克隆输入检查为本仓独立实现；新接口和产品流程可参考，不能直接复制外部实现。

## 必须更新的旧认识

1. 最新 OSS 已移除远程 Worker、远程计算设备和 GPU 共享，迁往 Pro；这不等于移除了远程 API 连接。[变更记录](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/CHANGELOG.md)
2. VoiceStudio 已有电话 Agent、ASR→LLM→TTS、barge-in 和缓冲清理；“有 VoiceAgent”不是我们的独有优势。[电话 Agent](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/agent.py)
3. VoiceStudio 的本地引擎、批处理、质量检查是实际服务/GUI 路径；我们的模型指南和字段不能自动标成同等级能力。
4. Omni 原生 ASR 目前只接专业听写，不应宣称已覆盖长视频转录、克隆参考转写和所有级联对话。

## 改进依赖图（不是当前调用架构）

```mermaid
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
```

## 证据等级

- **待补齐/候选**：只有想法、目录、字段或局部适配，不代表完整流程可用。
- **代码接入/部分接入**：核对了执行器和入口；未推断实际效果或全平台可用。
- **部分实测**：本仓有具体音频/设备/打包场景的既有证据，范围受限。
- **本轮补强**：此次已改动并测试的范围；不自动成为“整体胜过对手”的证据。
- **同条件胜出**：本报告没有任何一项达到此等级。

## 准备与运行

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| F01 首次启动与任务内修复<br>**交集 · P0** | SetupGate、运行时恢复、任务内模型准备。 | **部分接入**：工作室和转录预检、本地模型安装、错误保留素材已接入；入口分散。 | 缺一处准备完成后自动返回原任务的统一闭环。 | 全新用户从任务页到首次成功≤3次必要操作（不计录入与许可），缺项修复后素材100%保留。 |
| F02 模型与引擎能力目录<br>**交集 · P0** | TTS/ASR 注册与硬件、设计、克隆能力元数据。 | **部分接入**：audio.cpp 可安装目录与研究候选目录并存，平台能力有声明。 | 需把候选、适配器、安装完整、实际推理成功严格分开。 | 每个可选引擎标明状态、位置、许可和最近验证；候选不能启动生成。 |
| F03 模型许可与条款变更<br>**交集 · P0** | 许可类别、原文确认、条款改变后重新确认。 | **部分接入**：模型安装有许可确认；多项模型使用通用上游许可标识。 | 缺精确条款版本与模型来源的统一可追溯记录。 | 保存模型revision、许可URL/正文hash、确认时间；条款变更触发重新确认。 |
| F04 下载、校验、取消与修复<br>**交集 · P0** | 分段下载、缓存修复、取消和状态提示。 | **代码接入**：audio.cpp 下载、SHA校验、安装互斥/回滚；Omni有固定文件校验。 | Omni安装仍为CLI，尚未纳入GUI安装进度和取消。 | GUI一处安装全部依赖，断网/重启/取消10轮不产生伪就绪和损坏模型。 |
| F05 进程监督与失败恢复<br>**交集 · P0** | runtime、sidecar注册、取消和恢复。 | **代码接入**：audio.cpp监督、Omni受监督子进程、取消/退出清理与空闲卸载。 | 缺跨引擎统一资源与健康面板；本机个别链路实测不覆盖全部。 | 20轮启动/取消/崩溃/重启，无孤儿进程；错误定位到程序、模型或推理阶段。 |
| F06 内存预算与按需卸载<br>**交集 · P1** | memory_budget、model_lifecycle、租约与性能档位。 | **部分接入**：单引擎生命周期与Omni空闲60秒释放。 | 缺ASR/TTS/LLM同时运行的总内存预算和OOM前排队。 | 低内存机器上明确串行/卸载策略；并发任务不重复加载同一模型。 |
| F07 跨平台与离线安装包<br>**交集 · P1** | Electron发布流程、CPU/CUDA/MPS；Windows ARM标实验。 | **部分接入**：Tauri客户端；audio.cpp有Mac/Windows资源；Omni包内识别已在本机隔离验证。 | 本轮Mac Omni要求26.2+；Windows/Linux全链路未建立同等级实测。 | 每个平台做空用户目录/无开发依赖安装验收，明确最低OS与支持后端。 |
| F08 多语言覆盖与质量<br>**交集 · P1** | README宣称646语言来自默认模型；不同引擎语言集合不同。 | **部分接入**：中文/中英混说为重点，多供应商/模型语言能力不同。 | 语言标签不等于各语言真实音质或准确率；没有646语言对照评测。 | 先固定普通话/中英混说/英语三个用例集，界面只承诺已验证组合。 |

F01 证据：[VS: setup-gate.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/components/setup-gate.tsx) · [VS: runtime-download.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/main/runtime-download.ts) · [本仓: studio-readiness.mjs](../../server/src/app/studio-readiness.mjs) · [本仓: LocalModelPanel.jsx](../../web/src/LocalModelPanel.jsx)

F02 证据：[VS: tts_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py) · [VS: asr_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py) · [本仓: catalog.json](../../config/local-models/catalog.json) · [本仓: model-selection-guide.js](../../web/src/model-selection-guide.js) · [本仓: voice-capability-manifest.mjs](../../shared/voice-capability-manifest.mjs)

F03 证据：[VS: model_licenses.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/model_licenses.py) · [VS: model_licenses.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/model_licenses.py) · [本仓: catalog.json](../../config/local-models/catalog.json) · [本仓: asset-manager.mjs](../../server/src/local-models/asset-manager.mjs)

F04 证据：[VS: segmented_download.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/segmented_download.py) · [VS: hf_cache_repair.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/hf_cache_repair.py) · [本仓: downloader.mjs](../../server/src/local-models/downloader.mjs) · [本仓: install-omni-asr.mjs](../../scripts/install-omni-asr.mjs)

F05 证据：[VS: proc_registry.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/proc_registry.py) · [VS: runtime-project.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/main/runtime-project.ts) · [本仓: runtime-manager.mjs](../../server/src/local-models/runtime-manager.mjs) · [本仓: omni-asr.mjs](../../server/src/media/omni-asr.mjs)

F06 证据：[VS: memory_budget.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/memory_budget.py) · [VS: model_lifecycle.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/model_lifecycle.py) · [本仓: omni-asr.mjs](../../server/src/media/omni-asr.mjs) · [本仓: runtime-manager.mjs](../../server/src/local-models/runtime-manager.mjs)

F07 证据：[VS: CONTRACT.md](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/CONTRACT.md) · [VS: README.md](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/README.md) · [本仓: package-lingora-runtime.mjs](../../scripts/package-lingora-runtime.mjs) · [本仓: runtime-catalog.mjs](../../shared/local-models/runtime-catalog.mjs)

F08 证据：[VS: README.md](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/README.md) · [VS: tts_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py) · [本仓: cascade-tts-plugins.mjs](../../shared/cascade-tts-plugins.mjs) · [本仓: catalog.json](../../config/local-models/catalog.json)

## 克隆与音色

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| C01 本地声音克隆完整流程<br>**交集 · P0** | 参考音频→转写→生成→保存音色，多个本地TTS适配。 | **部分接入**：云端克隆页完整；本地audio.cpp参考音频/生成/声音库在模型管理路径。 | 同为克隆但本地、云端入口和参数未统一；未做同样本盲测。 | 上传→本地检查→自动参考转写→试听→保存≤3次必要操作；离线全链路可重放。 |
| C02 克隆前参考音频信号检查<br>**交集 · P0** | 参考输入有格式/时长/录音电平检查；生成音频另有按需质量检查。 | **本轮补强**：本轮新增本机自动解码、静音/损坏阻断、低音量/削波提示、直接更换音频。 | 仅信号检查，不能证明单说话人、无音乐、相似度或感知质量。 | 静音/损坏0次上传；检查无网络请求；有效样本可继续；迟到解码不能覆盖新选择。 |
| C03 参考音频自动转写与校对<br>**上游更完整 · P0** | 保存参考时复用已安装ASR，超时有界；生成前避免参考文稿缺失。 | **待补齐**：专业听写已有Omni；本地模型参考文本仍需独立提供。 | ASR未复用进克隆入口，可能造成错配和人工步骤。 | 本地自动转写可编辑；保存参考音频hash与文稿版本；不隐式下载、不覆盖人工校对。 |
| C04 参考片段选择与引擎使用范围<br>**上游更完整 · P1** | 按引擎提示实际使用片段，部分引擎选择最佳窗口。 | **待补齐**：克隆页按provider限制时长；当前主流程无自动最佳人声片段。 | 录音长短和模型实际条件长度未统一提示。 | 选片预览与实际提交字节一致，可撤销；不把裁剪当去噪。 |
| C05 声音库与上下文继续使用<br>**交集 · P0** | 保存音色、画像、引用、锁定和工作区使用。 | **代码接入**：音色存储、图库、预览、应用对话/工作室与人物记忆关联。 | 克隆成功仍跳到图库；未全部保持“回原稿继续”上下文。 | 保存后直接试听或用于原任务；失败重试无重复音色；音频引用不串号。 |
| C06 自然语言声音设计<br>**交集 · P1** | 按引擎can_design门控，设计候选与音色保存。 | **代码接入**：声音设计预览/确认/保存；本地Qwen设计模型在目录。 | 本地和云端设计闭环与支持语言需逐模型实测。 | 同描述生成3候选→盲选→保存→复用，结果与来源可追溯。 |
| C07 社区音色与设计预设<br>**交集 · P2** | 社区JSON/音频仓库、离线缓存、设计预设延迟合成。 | **部分接入**：内置人物风格卡与音色库；真实克隆需要样本，不捆绑公众人物录音。 | 缺等价远程社区订阅与内容验证、离线同步。 | 导入内容仅作数据，来源/模型/授权可见；缺模型时不伪装可试听。 |
| C08 音色资产打包与迁移<br>**上游更完整 · P1** | 便携omnivoice ZIP包含元数据、参考音频和可选画像。 | **部分接入**：音色ID导入与本地profile存储；不等于完整可移植音色资产包。 | 仅远程ID不能迁移本地参考文件、模型版本和文稿。 | 跨两台机器导入同一资产后可复现；相对路径、大小与归属校验，不能静默导入代码。 |

C01 证据：[VS: clone-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/clone/clone-page.tsx) · [VS: profiles.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/profiles.py) · [本仓: VoiceStudioPanel.jsx](../../web/src/VoiceStudioPanel.jsx) · [本仓: model-routes.mjs](../../server/src/app/model-routes.mjs) · [本仓: runtime-manager.mjs](../../server/src/local-models/runtime-manager.mjs)

C02 证据：[VS: reference-input.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/clone/reference-input.tsx) · [VS: audio_quality.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/audio_quality.py) · [本仓: clone-sample-quality.js](../../web/src/clone-sample-quality.js) · [本仓: VoiceStudioPanel.jsx](../../web/src/VoiceStudioPanel.jsx) · [本仓: design-clone-lifecycle.test.mjs](../../web/integration/design-clone-lifecycle.test.mjs)

C03 证据：[VS: profiles.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/profiles.py) · [VS: use-reference-transcript.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/hooks/use-reference-transcript.ts) · [本仓: local-dictation.mjs](../../server/src/media/local-dictation.mjs) · [本仓: LocalModelPanel.jsx](../../web/src/LocalModelPanel.jsx)

C04 证据：[VS: reference-usage.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/lib/reference-usage.ts) · [VS: tts_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py) · [本仓: VoiceStudioPanel.jsx](../../web/src/VoiceStudioPanel.jsx) · [本仓: quality-tips.mjs](../../server/src/voice/studio/quality-tips.mjs)

C05 证据：[VS: profiles.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/profiles.py) · [VS: saved-voices-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/clone/saved-voices-page.tsx) · [本仓: profile-store.mjs](../../server/src/voice/studio/profile-store.mjs) · [本仓: VoiceGallery.jsx](../../web/src/VoiceGallery.jsx)

C06 证据：[VS: design-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/design/design-page.tsx) · [VS: tts_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py) · [本仓: VoiceDesignPanel.jsx](../../web/src/VoiceDesignPanel.jsx) · [本仓: catalog.json](../../config/local-models/catalog.json)

C07 证据：[VS: community.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/community.py) · [本仓: preset-catalog.mjs](../../server/src/voice/studio/preset-catalog.mjs) · [本仓: catalog.json](../../config/voice-presets/catalog.json)

C08 证据：[VS: marketplace.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/marketplace.py) · [VS: persona_bundle.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/persona_bundle.py) · [本仓: profile-store.mjs](../../server/src/voice/studio/profile-store.mjs) · [本仓: sample-asset-store.mjs](../../server/src/voice/studio/sample-asset-store.mjs)

## 语音生成

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| T01 基础TTS与克隆音色合成<br>**交集 · P0** | 多本地引擎统一合成；能力取决于已安装引擎。 | **代码接入**：实时与工作室分别路由；工作室支持DashScope/ListenHub/Gemini/local-audiocpp。 | 对话支持某供应商不代表其音色可用于所有制作入口。 | 声音选择只显示当前任务可执行音色；提供同文本试听与实际模型标识。 |
| T02 情绪、语速与韵律<br>**交集 · P1** | 情绪参考、采样控制、prosody mirror及后处理。 | **部分接入**：风格指令/速度参数、云模型情绪能力、局部后处理。 | 跨模型参数语义不同；没有统一真实韵律控制验证。 | 不支持的控件禁用并解释；同句盲测自然度、停顿、数字准确性。 |
| T03 发音词典与多语言规则<br>**上游更完整 · P1** | 语言作用域词典、行内发音覆写及持久存储。 | **待补齐**：听写有热词/别名替换；不是TTS发音词典。 | ASR术语纠正不能代替中文多音字/缩写发音控制。 | TTS中文多音字+英文缩写测试集，用户纠正一次后跨任务生效。 |
| T04 SSML与结构化停顿<br>**上游更完整 · P2** | ssml_lite解析及句子分块。 | **待补齐**：长文分块/段落停顿；未见公共SSML合同。 | 缺显式停顿/强调语义与降级规则。 | 支持安全子集；未知标签明确报错或降级，不能读出标签。 |
| T05 流式合成与首音频<br>**交集 · P0** | WebSocket TTS及OpenAI兼容流，按引擎支持。 | **代码接入**：实时级联分句TTS与播放队列；制作结果多为完整文件。 | 需要区分真增量生成与整段生成后的切片推送。 | 分别报告冷/热首音频p50/p95、尾延迟和取消后残留音频。 |
| T06 生成音频质量检查与回听定位<br>**上游更完整 · P1** | 生成音频按需扫描，异常时间段可点击回听。 | **待补齐**：本轮仅补克隆输入信号检查，输出还没有统一异常定位。 | 输入质量检查不等于合成结果验收。 | 输出削波/静音异常可点回听；坏片段单独重生成，不重跑整篇。 |

T01 证据：[VS: tts_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py) · [VS: generation.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/generation.py) · [本仓: studio-synthesis.mjs](../../shared/studio-synthesis.mjs) · [本仓: tts-config.mjs](../../server/src/voice/studio/tts-config.mjs)

T02 证据：[VS: prosody_mirror.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/prosody_mirror.py) · [VS: quality-controls.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/clone/quality-controls.tsx) · [本仓: tts-style.mjs](../../shared/tts-style.mjs) · [本仓: narrate.mjs](../../server/src/voice/studio/narrate.mjs)

T03 证据：[VS: pronunciation.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/pronunciation.py) · [VS: pronunciation.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/pronunciation.py) · [本仓: dictation-terms.mjs](../../shared/dictation-terms.mjs) · [本仓: tts-style.mjs](../../shared/tts-style.mjs)

T04 证据：[VS: ssml_lite.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/ssml_lite.py) · [本仓: narrate.mjs](../../server/src/voice/studio/narrate.mjs) · [本仓: story.mjs](../../server/src/voice/studio/story.mjs)

T05 证据：[VS: tts_stream.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/tts_stream.py) · [VS: openai_compat.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/openai_compat.py) · [本仓: sentence-stream.mjs](../../server/src/voice/cascade/sentence-stream.mjs) · [本仓: narrate.mjs](../../server/src/voice/studio/narrate.mjs)

T06 证据：[VS: audio_quality.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/audio_quality.py) · [VS: audio-quality.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/clone/audio-quality.tsx) · [本仓: clone-sample-quality.js](../../web/src/clone-sample-quality.js) · [本仓: narrate.mjs](../../server/src/voice/studio/narrate.mjs)

## 识别与学习

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| A01 文件转录与本地ASR<br>**交集 · P0** | 多ASR选择、readiness、转录历史和导出。 | **部分实测**：文件/YouTube转录、多适配器；Omni专业听写已真实运行。 | Omni尚未成为所有文件/长视频转录的统一选项。 | 同音频固定模型/机器，测CER/WER、RTF、p95和峰值内存；服务信息与产物一致。 |
| A02 系统级听写与光标输出<br>**上游更完整 · P1** | 桌面悬浮听写、快捷键、选中文本上下文与系统输出。 | **部分接入**：专业听写在工作台录音/导入后编辑复制；不是系统输入法。 | 缺全局按键→悬浮→当前输入框的完整闭环。 | 支持权限说明、输入焦点回退、取消不误粘贴；跨3类应用实测。 |
| A03 热词与本地文本润色<br>**交集 · P0** | 听写提示词、LLM润色与设置。 | **部分实测**：热词提示+确定性别名替换+Ollama，数字/否定表达保护。 | 保护是保守启发式，尚不能保证语义不变；RAG样本仍错识。 | 术语30条+数字/否定20条：纠正不新增事实；危险改写回退且原文随时可恢复。 |
| A04 说话人分离<br>**上游更完整 · P1** | pyannote与原生Sortformer选择及加载路径。 | **部分接入**：AutoSubs有diarize选项；Nemotron仅候选；字幕可保存speaker字段。 | 字段/CLI开关不等于内置离线分离已验证。 | 两人/三人/重叠讲话录音测DER与标签稳定性，结果能手工合并更名。 |
| A05 时间戳、字幕校对与导出<br>**交集 · P1** | 词级/句级字幕、对齐与多格式输出。 | **代码接入**：TXT/SRT/VTT/JSON、时间/说话人编辑与布局。 | 不同ASR对齐精度需验证；编辑文本会使词级对齐过期。 | 修改后无假词级对齐，字幕无负时长/交叠错误，原文与校对版可追溯。 |
| A06 转录学习与知识使用<br>**交集 · P1** | 转录历史、回放与导出；公开页面以转录管理为主。 | **代码接入**：搜索、时间戳回听、学习笔记、草稿恢复；Agent/资料库为独立入口。 | “转录→问AI→记忆”还需任务上下文贯通，不能宣称所有学习功能自动联动。 | 笔记与源片段绑定、重启恢复；回答可回到对应时间戳核对。 |

A01 证据：[VS: asr_backend.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py) · [VS: transcriptions-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/transcriptions/transcriptions-page.tsx) · [本仓: media-transcription.mjs](../../server/src/media/media-transcription.mjs) · [本仓: omni-asr.mjs](../../server/src/media/omni-asr.mjs) · [本仓: TranscriptionPanel.jsx](../../web/src/TranscriptionPanel.jsx)

A02 证据：[VS: dictation-output.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/main/dictation-output.ts) · [VS: use-native-dictation.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/hooks/use-native-dictation.ts) · [本仓: DictationPanel.jsx](../../web/src/DictationPanel.jsx)

A03 证据：[VS: dictation.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/dictation.py) · [VS: text_polish.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/text_polish.py) · [本仓: dictation-terms.mjs](../../shared/dictation-terms.mjs) · [本仓: local-dictation.mjs](../../server/src/media/local-dictation.mjs)

A04 证据：[VS: diarization_runtime.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/diarization_runtime.py) · [VS: diarization_native.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/diarization_native.py) · [本仓: autosubs-transcription.mjs](../../server/src/media/autosubs-transcription.mjs) · [本仓: TranscriptionPanel.jsx](../../web/src/TranscriptionPanel.jsx)

A05 证据：[VS: subtitle_segmenter.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/subtitle_segmenter.py) · [VS: exports.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/exports.py) · [本仓: TranscriptionPanel.jsx](../../web/src/TranscriptionPanel.jsx) · [本仓: media-transcription.mjs](../../server/src/media/media-transcription.mjs)

A06 证据：[VS: transcriptions-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/transcriptions/transcriptions-page.tsx) · [本仓: TranscriptionPanel.jsx](../../web/src/TranscriptionPanel.jsx) · [本仓: transcription-draft.js](../../web/src/transcription-draft.js) · [本仓: library-service.mjs](../../server/src/knowledge/library-service.mjs)

## 制作与项目

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| P01 有声书与长文<br>**交集 · P0** | 长文导入、解析、角色与可恢复渲染。 | **代码接入**：EPUB/章节导入、分块合成、逐章及整书WAV/M4B/ZIP。 | 断点粒度、角色一致性、跨重启恢复需要统一验收。 | 30分钟多章任务中断后仅补失败块，章节/声音/文稿版本一致。 |
| P02 故事、播客与多角色<br>**交集 · P1** | stories与角色音色工作流。 | **代码接入**：脚本生成/编辑、角色音色、故事/对谈合成。 | 需校验角色不串音、失败片段局部重试。 | 两角色20轮脚本，角色音色稳定、每句可追溯到角色与版本。 |
| P03 批量队列与重试<br>**上游更完整 · P0** | batch队列、任务状态、取消/重试/输出。 | **部分接入**：媒体job和通用Agent任务有状态；缺专用制作批量队列界面。 | 不应把通用任务数量当作批量制作闭环。 | 10文件批量可暂停/取消/重试失败项；已成功结果不重生成。 |
| P04 项目与跨重启恢复<br>**上游更完整 · P0** | 持久项目、生成记录与longform manifest恢复。 | **部分接入**：声音库存储、转录草稿和阅读进度分别持久化；媒体job Map在进程内。 | 缺统一项目资产/任务日志；Gateway重启后内存job不可恢复。 | 杀进程后恢复素材/文稿/音色/已完成片段；源文件丢失可重新关联。 |
| P05 视频配音基本链路<br>**交集 · P1** | 翻译/角色/分句配音、背景混音、导出。 | **代码接入**：媒体检查→ASR→翻译→TTS→时长适配→混音封装。 | 仅任务成功不能证明语义、发音和画面节奏合格。 | 同一3分钟视频，检查翻译、音色、时长溢出与字幕偏移；可逐句重做。 |
| P06 配音质量与韵律对齐<br>**上游更完整 · P1** | dub_qc、fit_planner、prosody_mirror与video_retime。 | **部分接入**：media-timing和音轨合成处理时长。 | 缺可视化逐段QC、语义复核与多策略对齐。 | 显示溢出片段与策略，不静默过度加速；数字/否定与源字幕一致。 |
| P07 人声/伴奏分离与降噪<br>**上游更完整 · P1** | vocal isolation、背景处理与音频DSP。 | **候选或局部**：模型指南登记，FFmpeg基础处理存在；未见统一双轨分离闭环。 | 目录不是可运行分离Worker。 | 上传→人声/伴奏双轨试听→导出；失败保留源文件和原混音。 |
| P08 声音转换与歌声转换<br>**交集 · P2** | 语音ASR再合成换声与RVC服务。 | **部分接入**：歌曲页Seed-VC转换适配，依赖外部本地服务。 | 语音转换与歌声转换是不同任务，不能互相等价。 | 分别验收歌词/语义保留、音高节奏与身份相似度，不以接口200判成功。 |
| P09 歌曲生成<br>**本仓扩展 · P2** | 本轮核对制作入口以语音为主；未见等价歌词歌曲生成闭环。 | **部分接入**：MiniMax/Mureka和ACE-Step适配及歌曲GUI。 | 本地ACE-Step可配置不代表模型已安装；与对手不应做无意义引擎数比较。 | 每个配置分别生成并保存来源、歌词与授权说明。 |
| P10 合成水印与检测<br>**上游更完整 · P2** | AudioSeal嵌入/检测、可见标记及开关。 | **待补齐**：模型来源可记录，未见通用声学水印生成/检测。 | 来源元数据不是嵌入水印。 | 嵌入/检测可追溯；报告重编码后误报漏报；不默认声称不可移除。 |

P01 证据：[VS: longform_import.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/longform_import.py) · [VS: longform_render.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/longform_render.py) · [本仓: longform-speak.mjs](../../server/src/voice/reader/longform-speak.mjs) · [本仓: export.mjs](../../server/src/voice/reader/weread/export.mjs)

P02 证据：[VS: stories.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/stories.py) · [VS: longform_parser.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/longform_parser.py) · [本仓: PodcastPanel.jsx](../../web/src/studio/PodcastPanel.jsx) · [本仓: story.mjs](../../server/src/voice/studio/story.mjs)

P03 证据：[VS: batch.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/batch.py) · [VS: batch-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/batch/batch-page.tsx) · [本仓: media-routes.mjs](../../server/src/app/media-routes.mjs) · [本仓: media-job.mjs](../../server/src/media/media-job.mjs)

P04 证据：[VS: projects.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/projects.py) · [VS: longform_resume.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/longform_resume.py) · [本仓: media-routes.mjs](../../server/src/app/media-routes.mjs) · [本仓: transcription-draft.js](../../web/src/transcription-draft.js) · [本仓: reader-progress.mjs](../../server/src/voice/reader/reader-progress.mjs)

P05 证据：[VS: dub_pipeline.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/dub_pipeline.py) · [VS: dub-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/dub/dub-page.tsx) · [本仓: media-orchestrator.mjs](../../server/src/media/media-orchestrator.mjs) · [本仓: MediaPanel.jsx](../../web/src/studio/MediaPanel.jsx)

P06 证据：[VS: dub_qc.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/dub_qc.py) · [VS: prosody_mirror.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/prosody_mirror.py) · [本仓: media-timing.mjs](../../server/src/media/media-timing.mjs) · [本仓: media-audio-compose.mjs](../../server/src/media/media-audio-compose.mjs)

P07 证据：[VS: dub_background.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/dub_background.py) · [VS: audio_dsp.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/audio_dsp.py) · [本仓: model-selection-guide.js](../../web/src/model-selection-guide.js) · [本仓: media-ffmpeg.mjs](../../server/src/media/media-ffmpeg.mjs)

P08 证据：[VS: voice_convert.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/voice_convert.py) · [VS: rvc.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/rvc.py) · [本仓: providers.mjs](../../server/src/singing/providers.mjs) · [本仓: SingingPanel.jsx](../../web/src/SingingPanel.jsx)

P09 证据：[VS: feature-catalog.md](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/docs/feature-catalog.md) · [VS: workflows-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/workflows/workflows-page.tsx) · [本仓: providers.mjs](../../server/src/singing/providers.mjs) · [本仓: SingingPanel.jsx](../../web/src/SingingPanel.jsx)

P10 证据：[VS: watermark.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/watermark.py) · [VS: watermark.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/watermark.py) · [本仓: audio-adapter-contract.mjs](../../shared/audio-adapter-contract.mjs)

## API与自动化

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| I01 统一语音HTTP API<br>**交集 · P0** | speech platform能力与多API路由。 | **代码接入**：/api/speech/capabilities/transcribe/synthesize/clone。 | GUI、CLI和API是否同状态、同执行器仍需统一。 | 同一输入经GUI/API得到一致provider和任务回执，错误码可恢复。 |
| I02 OpenAI兼容语音接口<br>**上游更完整 · P1** | /v1/audio/speech、transcriptions及流式合同。 | **待补齐**：本仓speech.v1合同；Omni内部接口兼容不等于Gateway公开兼容。 | 缺公开兼容层和SDK协议测试。 | 标准客户端覆盖非流式/流式/错误/取消；复用现有鉴权和执行器。 |
| I03 MCP语音服务<br>**交集 · P1** | 可被Agent调用的语音MCP工具和绑定。 | **部分接入**：有MCP客户端、ACP内置MCP及语音HTTP能力。 | 连接外部MCP不等于对外提供完整语音MCP工具。 | 同一语音能力生成HTTP/MCP schema，工具调用含进度、取消与本机文件边界。 |
| I04 可复用流程与监控文件夹<br>**上游更完整 · P1** | 可视化工作流和watch-folder批量触发。 | **部分接入**：共享workflow定义、Agent任务编排；无等价制作流程编辑器/监控文件夹闭环。 | Agent可执行任务不代表用户可重放的确定性制作配方。 | 保存流程版本，重复文件幂等，取消/重启不重复收费或覆盖文件。 |
| I05 远程计算Worker<br>**已移出上游OSS · P2** | 最新主线移除远程计算设备/Worker/GPU共享，迁往Pro；远程API配置不等于远程Worker。 | **未作为目标**：Gateway可远程连接，不是分布式推理调度。 | 旧报告的OSS远程Worker建议已过期。 | 当前不列入交集追赶；若以后做，另立资产权限、队列和调度设计。 |
| I06 本机边界、远程访问与凭据<br>**交集 · P0** | 本地/管理员依赖、令牌和浏览器边界；远程服务显式配置。 | **代码接入**：Gateway身份、配对和权限，speech/model本机操作限制。 | 需对每条新音频路由验证边界；本机识别指Gateway所在地，不一定是客户端。 | 无凭据远程请求被拒，错误与日志不含密钥；GUI说明音频实际处理位置。 |

I01 证据：[VS: speech_platform.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/speech_platform.py) · [本仓: speech-routes.mjs](../../server/src/app/speech-routes.mjs)

I02 证据：[VS: openai_compat.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/openai_compat.py) · [本仓: speech-routes.mjs](../../server/src/app/speech-routes.mjs) · [本仓: omni-asr.mjs](../../server/src/media/omni-asr.mjs)

I03 证据：[VS: mcp_server.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/mcp_server.py) · [VS: mcp_bindings.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/mcp_bindings.py) · [本仓: client-registry.mjs](../../server/src/capabilities/mcp/client-registry.mjs) · [本仓: builtin-mcp.mjs](../../server/src/backend/adapters/acp/builtin-mcp.mjs) · [本仓: speech-routes.mjs](../../server/src/app/speech-routes.mjs)

I04 证据：[VS: workflows-page.tsx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/features/workflows/workflows-page.tsx) · [VS: watch-folders.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/main/watch-folders.ts) · [本仓: voice-workflows.mjs](../../shared/voice-workflows.mjs) · [本仓: task-operations.mjs](../../server/src/orchestration/task-operations.mjs)

I05 证据：[VS: CHANGELOG.md](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/CHANGELOG.md) · [本仓: connection-profiles.mjs](../../shared/gateway/connection-profiles.mjs)

I06 证据：[VS: dependencies.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/dependencies.py) · [VS: auth.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/auth.py) · [本仓: identity.mjs](../../server/src/core/identity.mjs) · [本仓: gateway-access.mjs](../../server/src/access/gateway-access.mjs) · [本仓: speech-routes.mjs](../../server/src/app/speech-routes.mjs)

## 实时Agent

| ID / 能力 | VoiceStudio 源码 | 本仓状态 | 差异与下一步 | 验收门槛 |
|---|---|---|---|---|
| R01 实时对话与打断<br>**交集 · P0** | 电话Agent串联ASR→LLM→TTS，有barge-in和缓冲清理。 | **代码接入**：端到端与级联实时对话，播放中断与工具协作。 | 不能以有实时Agent宣称独有或更快。 | 同脚本回合测首响应p95、误打断率、取消后残播和已听历史一致性。 |
| R02 电话接入<br>**上游更完整 · P2** | Twilio接入、来去电会话、通话任务。 | **待补齐**：主链路为桌面/浏览器；未见Twilio电话接入实现。 | 不把桌面双工标为PSTN电话已支持。 | 先沙箱呼入/挂断/重连；拨号和对外通话需单独授权及费用控制。 |
| R03 VAD与回声控制<br>**交集 · P0** | 通话能量端点与AEC服务。 | **部分实测**：Silero/能量回退、采集端AEC、macOS路径。 | 噪声、扬声器回放及轻声的统一设备基准尚缺。 | 安静/噪声/回放三组真实录音报告漏检、误触发、端点延迟。 |
| R04 Smart Turn语义轮次<br>**本仓扩展 · P0** | 所核对通话链路用能量端点；未见Smart Turn接入。 | **部分实测**：本地Smart Turn门控已接入，超时回退VAD。 | 没有同录音的unfinished/finished/wait评测，不能用外部JEV表格证明本系统。 | 中文/英文长停顿未完句各100条；分别报告误抢话和尾延迟，不只报总准确率。 |
| R05 自定义关键词唤醒<br>**本仓扩展 · P1** | 本轮扫描未见同等自定义KWS路径；系统听写快捷键另有实现。 | **部分实测**：桌面sherpa-onnx自定义中英文KWS，客户端作用域。 | 需噪声/相似词/多人评测，不能从单次命中推导日常可用性。 | 10小时环境音误唤醒次数与不同距离召回率；休眠音频不离机。 |
| R06 Agent记忆与知识库<br>**本仓扩展 · P1** | persona与通话任务上下文；不等于统一长期Agent记忆。 | **代码接入**：多记忆provider、资料库、任务与人物音色关联。 | 不同记忆后端能力需分层，跨场景检索准确性尚待基准。 | 可查询/更正/删除记忆；回答带来源，错误记忆不改变音色或任务权限。 |
| R07 视觉上下文与屏幕理解<br>**交集 · P2** | 视频上下文分析、听写选中文本/应用上下文。 | **部分接入**：实时视觉门控和屏幕理解通道。 | 离线视频理解与实时帧决策不可等价，需任务分别验证。 | 屏幕变化触发、隐私边界、端到端决策延迟与误操作各自记录。 |
| R08 实时翻译与同传<br>**交集 · P1** | 翻译引擎与配音翻译路径；核对页面未建立同等实时同传验收。 | **部分接入**：实时翻译页有快/均衡/整句策略，复用级联STT→翻译→TTS。 | 离线字幕翻译与实时同传不能混算质量和延迟。 | 中英双向会议样本，分别测译文忠实度、耳尾时差、重复/漏译和可打断性。 |

R01 证据：[VS: agent.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/agent.py) · [VS: session.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/session.py) · [本仓: vad.mjs](../../server/src/voice/cascade/vad.mjs) · [本仓: playback-position.js](../../web/src/realtime/playback-position.js)

R02 证据：[VS: telephony_twilio.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/telephony_twilio.py) · [VS: twilio.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/twilio.py) · [本仓: useRealtimeVoice.js](../../web/src/useRealtimeVoice.js)

R03 证据：[VS: agent.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/agent.py) · [VS: aec.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/aec.py) · [本仓: silero-vad.mjs](../../server/src/voice/cascade/silero-vad.mjs) · [本仓: voice-capability-manifest.mjs](../../shared/voice-capability-manifest.mjs)

R04 证据：[VS: agent.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/agent.py) · [本仓: smart-turn-model.mjs](../../server/src/voice/cascade/smart-turn-model.mjs) · [本仓: smart-turn.zh.md](../../docs/reference/smart-turn.zh.md)

R05 证据：[VS: use-native-dictation.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/hooks/use-native-dictation.ts) · [本仓: wake-word-keywords.test.mjs](../../desktop/test/wake-word-keywords.test.mjs) · [本仓: voice-capability-manifest.mjs](../../shared/voice-capability-manifest.mjs)

R06 证据：[VS: personas.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/personas.py) · [VS: agent.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/telephony/agent.py) · [本仓: memory-runtime.mjs](../../server/src/conversation/memory-runtime.mjs) · [本仓: library-service.mjs](../../server/src/knowledge/library-service.mjs)

R07 证据：[VS: video_context.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/video_context.py) · [VS: use-dictation-selection.ts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/electron/src/renderer/src/hooks/use-dictation-selection.ts) · [本仓: capability-coverage.md](../../docs/capability-coverage.md)

R08 证据：[VS: translation_engines.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/translation_engines.py) · [VS: dub_translate.py](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/api/routers/dub_translate.py) · [本仓: LiveTranslatePanel.jsx](../../web/src/LiveTranslatePanel.jsx) · [本仓: media-translation.mjs](../../server/src/media/media-translation.mjs)

## 引擎逐项映射

以源码注册表而非宣传页计数：17 个 TTS、11 个 ASR（包括隔离执行器变体）。同模型家族≠同量化、同执行器、同质量；不以引擎数量作为优越性指标。

| 类型 | 上游引擎 | 本仓对应状态 | 明确边界 |
|---|---|---|---|
| TTS | [indextts2](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3300) | 同模型家族 | IndexTTS2/2.5 GGUF目录及audio.cpp执行器；需逐模型烟测。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [omnivoice-gguf](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3305) | 同模型家族 | audio.cpp OmniVoice GGUF；执行器和量化版本不同。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [supertonic3](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3311) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [moss-tts-v15](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3317) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [dots-tts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3318) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [omnivoice-subprocess](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3324) | 不同执行器 | 本仓OmniVoice CLI子进程路径；需统一监督、取消和声音库存储。 [本仓证据](../../server/src/voice/cascade/adapters/omnivoice-tts.mjs) |
| TTS | [pockettts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3329) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [confucius4-tts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3335) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [audiocpp](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3342) | 同执行器不同模型集 | 双方用audio.cpp v0.7.4；上游该适配器重点Breeze-TTS-2，本仓目录为Index/VoxCPM2/OmniVoice/Qwen3-TTS。 [本仓证据](../../shared/local-models/runtime-catalog.mjs) |
| TTS | [omnivoice](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3404) | 同模型家族 | 有OmniVoice CLI适配和audio.cpp目录；不等于所有路径同质量。 [本仓证据](../../shared/cascade-tts-plugins.mjs) |
| TTS | [cosyvoice](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3405) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [kittentts](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3406) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [mlx-audio](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3407) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [voxcpm2](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3408) | 同模型家族 | audio.cpp目录登记VoxCPM2 GGUF；不是上游Python适配器。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [moss-tts-nano](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3409) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [gpt-sovits](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3411) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| TTS | [sherpa-onnx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/tts_backend.py#L3412) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../config/local-models/catalog.json) |
| ASR | [whisperx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2716) | 间接扩展 | AutoSubs扩展可提供对齐/分离，未接原生WhisperX生命周期。 [本仓证据](../../server/src/media/autosubs-transcription.mjs) |
| ASR | [faster-whisper](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2717) | 服务适配 | 级联支持faster-whisper服务；不代表自带相同安装管理。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [mlx-whisper](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2718) | 已实际运行 | 本仓文件/专业听写支持本机MLX Whisper；此前tiny样本已跑通。 [本仓证据](../../server/src/media/local-dictation.mjs) |
| ASR | [pytorch-whisper](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2719) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [nemo-parakeet](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2720) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [parakeet-mlx](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2721) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [moonshine](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2722) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [funasr](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2723) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [sherpa-onnx-asr](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2724) | 未接等价执行器 | 当前安装目录和语音执行器中未见该引擎；研究推荐、KWS或通用HTTP配置不视为集成。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |
| ASR | [openai-compat-asr](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2725) | 协议需核对 | Omni内部提供兼容接口；Gateway调用与公开兼容能力需要分别验收。 [本仓证据](../../server/src/media/omni-asr.mjs) |
| ASR | [faster-whisper-isolated](https://github.com/debpalash/VoiceStudio/blob/7703ca66da77b8d130e6d1d3b2e67d979fa5a77f/backend/services/asr_backend.py#L2681) | 执行器待补 | 本仓服务调用隔离不等于内置faster-whisper子进程安装与恢复。 [本仓证据](../../server/src/voice/cascade/adapters/stt.mjs) |

本仓其他路径：

- **SGLang Omni native Qwen3-ASR**：专业听写实测；未全局接入。[证据](../../server/src/media/omni-asr.mjs)
- **Qwen3-TTS GGUF Base/CustomVoice/VoiceDesign**：本地目录/执行器；逐模型验证不足。[证据](../../config/local-models/catalog.json)
- **DashScope/Fish/MiniMax/ListenHub/Gemini**：云适配；工作室支持子集。[证据](../../shared/cascade-tts-plugins.mjs)
- **FireRed/Hojo/R2T2**：ASR服务适配，需单独部署验证。[证据](../../server/src/voice/cascade/adapters/stt.mjs)
- **macOS say/Piper**：系统或本机TTS路径；不是高相似度克隆。[证据](../../server/src/voice/cascade/adapters/piper-tts.mjs)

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
