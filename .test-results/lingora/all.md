# 聆界能力测试 · all

passed · 40 项能力 · 405/405 个通过事件

映射能力测试；仅当前运行阶段有效。未调用真实云模型，不证明所有程序路径无误。HTTP/WS/浏览器及模型fixture具体边界见每条能力。

| 能力 | 状态 | 单元 | 集成 |
|---|---|---|---|
| realtime.cascade · 语音级联与流式输出 | passed | passed, passed | passed |
| realtime.interrupt · 打断、取消与后续恢复 | passed | passed, passed | passed |
| agent.local · 本地 Agent 进程与会话 | passed | passed, passed | passed |
| agent.permissions · 权限归属与拒绝 | passed | passed, passed | passed, passed |
| memory.context · 当轮语音记忆 | passed | passed, passed | passed |
| knowledge.retrieval · 资料库管理、本地知识检索与重建 | passed | passed, passed, passed, passed, passed | passed, passed, passed |
| client.recovery · 客户端协议断线回放 | passed | passed | passed |
| voice.default · 默认对话音色与后续连接生效 | passed | passed, passed | passed |
| client.notification_isolation · 后台任务结果按对话隔离 | passed | passed, passed | passed |
| settings.global · 全局 Agent 与服务环境设置 | passed | passed, passed | passed |
| singing.local · 本机歌曲生成与歌声转换 | passed | passed, passed | passed, passed, passed, passed, passed, passed |
| studio.readiness · 工作室依赖真实状态 | passed | passed, passed | passed |
| singing.online · MiniMax 与 Mureka 在线歌曲 | passed | passed, passed | passed, passed, passed, passed, passed |
| agent.local_resources · 本机资源只读授权与受控 MCP 读取 | passed | passed, passed | passed |
| voice.diagnostics · 隐私安全语音耗时诊断 | passed | passed | passed, passed |
| studio.credentials · 创作与对话语音服务凭据隔离 | passed | passed, passed | passed |
| studio.workbench · 工作台配音 | passed | passed, passed | passed, passed |
| studio.library · 声音库收藏、标签、试听与下载 | passed | passed, passed | passed |
| studio.design · 声音设计与审核 | passed | passed, passed | passed, passed, passed |
| studio.clone · 声音克隆与切换 | passed | passed | passed, passed, passed, passed, passed |
| studio.story · 多角色故事 | passed | passed, passed, passed, passed | passed, passed, passed |
| studio.reading · 读物导入、朗读与进度 | passed | passed, passed | passed, passed, passed |
| model.catalogue · 模型库类别、场景、变体与能力边界 | passed | passed, passed | passed |
| client.layout · 九入口响应式与草稿状态保留 | passed | passed | passed, passed, passed |
| client.environment · 本机语音、配置密钥及Agent启动恢复 | passed | passed, passed | passed, passed |
| client.startup · 冷启动轮询及连接状态自动恢复 | passed | passed | passed, passed, passed |
| client.agent-home · 双Agent首页、示例草稿、能力导航与记忆只读查看 | passed | passed, passed | passed, passed |
| client.conversation · 对话状态、真实波形、重连与无覆盖布局 | passed | passed, passed, passed, passed, passed | passed, passed, passed, passed, passed |
| client.demos · 样本中心、真实离线资产、预览与主动执行边界 | passed | passed, passed | passed, passed, passed |
| client.header · 对话页紧凑语音设置与当前音色 | passed | passed, passed, passed | passed |
| client.library · 独立资料工作区与当前对话人设 | passed | passed | passed |
| client.voice-library · 声音库卡片与对话默认音色入口 | passed | passed, passed | passed, passed, passed, passed, passed, passed |
| client.history · 历史会话管理与跨会话隔离 | passed | passed | passed, passed, passed, passed |
| client.settings · 统一全局设置与显式重启 | passed | passed | passed |
| media.autosubs · AutoSubs 本地转录与字幕校对 | passed | passed, passed, passed, passed | passed, passed |
| ui.design-system · 默认工作台与统一控件设计规范 | passed | passed, passed, passed | passed, passed, passed, passed |
| client.local-resources · 本机资源只读授权与对话引用 | passed | passed, passed | passed, passed, passed, passed |
| client.voice-diagnostics · 语音诊断日志查看与筛选导出 | passed | passed | passed, passed |
| media.transcription · 音视频转录与字幕 | passed | passed, passed, passed | passed, passed, passed |
| media.dubbing · 视频配音、混流与失败恢复 | passed | passed, passed, passed | passed, passed, passed, passed, passed |

## realtime.cascade

真实级联 WebSocket、VAD、生产 ASR/TTS 适配器和 LLM SSE 跨本地端口；供应商是受控协议服务器，未评价真实语音识别质量或云可用性。

- unit · passed · server/test/cascade-session-audio.test.mjs :: a spoken turn flows: speech events, transcript, then a model response
- unit · passed · server/test/cascade-llm-adapter.test.mjs :: assembles a tool call streamed across multiple chunks
- integration · passed · server/test/core-capability-integration.test.mjs :: loopback cascade carries PCM through real ASR, LLM and TTS transports

## realtime.interrupt

集成显式 response.cancel、活动 TTS 连接与下一次文本回复；真人抢话/扬声器回声由单元场景覆盖，未做麦克风硬件端到端。

- unit · passed · server/test/cascade-cancel-late-audio.test.mjs :: late TTS audio after barge-in cancel is not emitted
- unit · passed · server/test/cascade-barge-in.test.mjs :: session cancels after sustained non-backchannel partial
- integration · passed · server/test/core-capability-integration.test.mjs :: loopback cancellation terminates active speech and permits a new response

## agent.local

生产 AcpProcessClient 启动隔离 Node 子进程，经真实 NDJSON 标准流协商会话、权限与流式消息；未启动 Claude Code/Codex 等真实付费后端，不代表全 Gateway 委派任务已端到端验收。

- unit · passed · server/test/acp-process-client.test.mjs :: keeps session object identity stable across re-registration
- unit · passed · server/test/agent-client-selection.test.mjs :: AgentClient owns exactly one injected backend instance
- integration · passed · server/test/core-capability-integration.test.mjs :: local Agent performs initialize, session, permission and streamed result over child stdio

## agent.permissions

批准和拒绝均经进程协议往返，并核验 Session owner；工具执行为受控 fixture，不读写用户文件。

- unit · passed · server/test/session-permission-policy.test.mjs :: keeps automatic permission scoped to one owner and frontend session
- unit · passed · server/test/task-authorization.test.mjs :: resolves authorization without mutating the pending request
- integration · passed · server/test/core-capability-integration.test.mjs :: local Agent performs initialize, session, permission and streamed result over child stdio
- integration · passed · server/test/core-capability-integration.test.mjs :: local Agent permission rejection crosses child stdio without authorizing the tool

## memory.context

生产 VoiceMem 检索器使用真实本地 HTTP 请求，检查 session/turn、返回事实、取消及下一轮不泄漏；不测试真实向量/情绪模型与上游尚未合并的记忆写入。

- unit · passed · server/test/voicemem-turn-context.test.mjs :: stale partial requests are cancelled and short partials do not query
- unit · passed · server/test/cascade-turn-context.test.mjs :: prefetches on partial and reuses the current-turn result without mutating instructions
- integration · passed · server/test/core-capability-integration.test.mjs :: VoiceMem uses loopback HTTP and keeps context scoped to the current turn

## knowledge.retrieval

真实临时 Markdown 文件、生产本地 provider ingest/search、新实例重建及不同知识库隔离；真实 Gateway HTTP 验证桌面默认开启、文本导入/list/remove、请求归属不可伪造、LocalDomainKnowledge 检索归属隔离、删除保留原始文件与显式关闭。测试使用隔离配置目录和禁用模型的摘要器，不调用云模型，不覆盖尚未合并 LightRAG、远程 RAG 或真实 PDF 转换质量。

- unit · passed · server/test/knowledge-local.test.mjs :: chunks markdown by headings
- unit · passed · server/test/knowledge-runtime.test.mjs :: keeps model request fields separate from trusted Gateway context
- unit · passed · server/test/domain-library-policy.test.mjs :: domain library defaults on only for the desktop host
- unit · passed · server/test/domain-library-policy.test.mjs :: explicit domain library configuration overrides desktop defaults
- unit · passed · server/test/domain-library-policy.test.mjs :: blank domain library values use the host default without mutating env
- integration · passed · server/test/core-capability-integration.test.mjs :: local knowledge rebuilds from isolated Markdown and separates knowledge bases
- integration · passed · server/test/domain-library-http-integration.test.mjs :: desktop domain HTTP imports lists retrieves and removes documents without a model
- integration · passed · server/test/domain-library-http-integration.test.mjs :: explicitly disabled domain library stays unavailable over HTTP

## client.recovery

生产协议 Session 与 ReplayBuffer 经两个实际 WebSocket 连接协商并回放遗漏任务；夹具模拟 Gateway 的传输胶水，不等同桌面 UI/完整 Gateway 进程重启。

- unit · passed · server/test/gateway-client-protocol-session.test.mjs :: shares a bounded Task replay cursor across protocol connections
- integration · passed · server/test/core-capability-integration.test.mjs :: Gateway protocol replays missed tasks across real WebSocket connections

## voice.default

真实Gateway HTTP确认、隔离配置文件写入与重读、旧/新级联WebSocket连接；验证旧连接音色快照稳定、新连接使用确认音色、连续同供应商保留模型及切供应商重置模型。合成器为受控适配器，不调用真实模型，不承诺旧会话立即切音色；回执明确下次连接生效。

- unit · passed · server/test/voice-studio-service.test.mjs :: import voice creates a ready profile and confirm can skip restart
- unit · passed · server/test/voice-studio-service.test.mjs :: confirm fails without a matching profile and never persists
- integration · passed · server/test/voice-default-http-integration.test.mjs :: voice confirmation persists defaults and applies only to subsequent cascade connections

## client.notification_isolation

真实 Gateway WebSocket、任务执行与持久历史；只有音频 provider 为无外部请求 fixture。验证新会话与跨 owner 不领取旧结果、不污染历史，原会话恢复；未确认播放断线后仍保持归属。

- unit · passed · server/test/task-notification-queue.test.mjs :: claims only matching pending notifications in creation order
- unit · passed · test/test-runtime-isolation.test.mjs :: test workers keep default Gateway task writes outside inherited user directories
- integration · passed · server/test/session-notification-isolation.test.mjs :: real Gateway reconnect claims only its own session tasks and leaves new conversations empty

## settings.global

独立 CLI 子进程配置后重新读取；临时资产目录与运行时目录分离，保留未知配置、不回显服务密钥、保存不重启。安装诊断只检查可执行文件，不调用登录或模型。

- unit · passed · test/lingora-environment.test.mjs :: desktop Agent settings persist in asset directory and reread without exposing credentials
- unit · passed · test/lingora-environment.test.mjs :: Gateway mode and desktop settings resolve the same asset config with runtime directories separated
- integration · passed · test/lingora-environment.test.mjs :: desktop configure command persists Agent settings and a separate status process rereads them

## singing.local

真实HTTP路由与本机任务服务协议fixture、真实Node子进程代替Seed Python验证CLI与取消；不加载真实模型、不调用云、不下载权重。尚未验证实际生成质量与GPU依赖。

- unit · passed · server/test/singing-integration.test.mjs :: singing provider configuration is explicit local only and does not pretend configured models are ready
- unit · passed · test/lingora-environment.test.mjs :: local media configuration validates paths and loopback URLs and never exposes its secret
- integration · passed · server/test/singing-integration.test.mjs :: singing routes drive official ACE task polling and isolate upload jobs output and cancellation by owner
- integration · passed · server/test/singing-integration.test.mjs :: Seed singing conversion invokes fixed offline CLI flags and cancels the actual child process
- integration · passed · server/test/singing-integration.test.mjs :: singing conversion accepts only owner uploaded assets and rejects supplied filesystem paths
- integration · passed · web/integration/singing.test.mjs :: singing: real capability gates submission, drafts persist and generated media downloads without changing voice defaults
- integration · passed · web/integration/singing.test.mjs :: singing: conversion uploads explicit source and reference, cancellation and failure preserve retryable drafts
- integration · passed · web/integration/local-media-settings.test.mjs :: media settings: native configuration preserves secrets and drafts, clears paths and saves without installing or restarting

## studio.readiness

真实HTTP路由、注入程序检查结果，不运行模型；明确二进制可启动、参数已配置、未验证与缺失的区别，不回显密钥或底层错误。

- unit · passed · server/test/studio-readiness.test.mjs :: studio readiness distinguishes configured speech from verified binaries without exposing secrets
- unit · passed · server/test/studio-readiness.test.mjs :: studio speech dependency checks preserve unknown providers and distinguish local versus remote endpoints
- integration · passed · server/test/studio-readiness.test.mjs :: readiness HTTP reports missing and failed checks without running inference or leaking process errors

## singing.online

隔离 HTTP 协议 fixture 与浏览器验证在线提交、查询、输出、取消及配置；不使用真实账户，不证明服务权限、余额或歌曲质量。

- unit · passed · test/lingora-environment.test.mjs :: online music configuration validates regions, preserves blank keys and masks credentials
- unit · passed · server/test/studio-readiness.test.mjs :: studio readiness treats cloud music keys as configuration only and local singing as optional
- integration · passed · server/test/singing-integration.test.mjs :: online music HTTP preserves Mureka choices and MiniMax MP3 without repeating paid submissions
- integration · passed · server/test/singing-integration.test.mjs :: online music rejects unsafe media URLs and cancelled requests before a paid POST
- integration · passed · web/integration/singing.test.mjs :: singing online: provider selection submits explicitly without local duration and preserves every downloadable result
- integration · passed · web/integration/vertical-mounted.test.mjs :: studio mounted singing: explicit cloud failure preserves draft across navigation and retry completes without changing dialogue voice
- integration · passed · web/integration/singing.test.mjs :: singing recovery: completed song remains downloadable after a failed replacement request

## agent.local_resources

临时目录与真实 HTTP/MCP；owner绑定、路径和撤销保护仅约束Gateway资源工具，不约束Agent原生shell；非真实Agent端到端测试。

- unit · passed · server/test/local-resources.test.mjs :: local resource grants enforce ownership, revoke, traversal, symlink and changed-root boundaries
- unit · passed · server/test/local-resources.test.mjs :: local resources persist only persistent grants and fail closed on corrupt or unwritable store
- integration · passed · server/test/local-resources.test.mjs :: local resource authenticated HTTP grants feed owner-bound MCP reads and revocation

## voice.diagnostics

真实HTTP与级联Session隔离适配器；不调用云服务，客户端回执不是硬件声学测量。Gateway进程内最多500条，重启清空，无原始话音文本。

- unit · passed · server/test/voice-diagnostics.test.mjs :: voice diagnostics redact payloads, isolate owners, bound retention and measure explicit stages
- integration · passed · server/test/voice-diagnostics.test.mjs :: voice diagnostics HTTP requires identity and exposes only its bounded runtime ring
- integration · passed · server/test/cascade-session-audio.test.mjs :: cascade diagnostics report physical speech end before ASR completion and response-scoped synthesis readiness

## studio.credentials

临时HTTP与注入合成适配器；不发送付费云请求，不证明实际账号或音质可用。

- unit · passed · server/test/studio-tts-config.test.mjs :: studio TTS never uses another conversation provider credentials or model
- unit · passed · server/test/voice-story.test.mjs :: story reports distinct speakers separately from segments and preserves zero pause
- integration · passed · server/test/voice-routes.test.mjs :: studio synthesis isolates its credentials from conversation providers and missing keys fail before synthesis

## studio.workbench

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-narrate.test.mjs :: splitNarrationText splits on sentence endings
- unit · passed · server/test/voice-narrate.test.mjs :: synthesizeNarration builds monotonic alignment with join pauses
- integration · passed · server/test/studio-integration.test.mjs :: workbench HTTP narrates persisted voice into aligned WAV and recovers after provider failure
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: native workbench switches real decoded results through one playback channel

## studio.library

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-profile-gallery.test.mjs :: store defaults favorite/tags and patch persists without status change
- unit · passed · server/test/voice-profile-gallery.test.mjs :: list and gallery helpers filter favorite tag and q
- integration · passed · server/test/studio-integration.test.mjs :: library HTTP edits persist across store reload and remain owner isolated

## studio.design

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-design.test.mjs :: design uses verified CosyVoice model and stores a pending voice before review
- unit · passed · server/test/voice-design.test.mjs :: malformed or denied provider responses never create a usable voice
- integration · passed · server/test/studio-integration.test.mjs :: design HTTP preserves pending identity through review failure then enables narration
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: design can preview an existing approved voice and retry a failed preview
- integration · passed · web/integration/design.test.mjs :: studio design: approval gates workbench use and shares the created voice with library

## studio.clone

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-studio-service.test.mjs :: clone preset with mock provider then confirm persists voice
- integration · passed · server/test/studio-integration.test.mjs :: clone HTTP publishes sample to provider then selects voice and rejects invalid samples
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: clone recorder stops a late microphone grant after leaving the tab
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: clone upload rejects empty audio before it becomes an applicable sample
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: native clone sample decodes locally and stops Web Audio when leaving clone
- integration · passed · web/integration/design-clone-lifecycle.test.mjs :: native preview decodes a real PCM WAV with browser Web Audio

## studio.story

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-story.test.mjs :: mergeStoryNarrations creates one timeline with speaker labels
- unit · passed · server/test/voice-story.test.mjs :: synthesizeStory rejects incomplete segments
- unit · passed · web/test/story-project.test.mjs :: story project round trip preserves ordered incomplete drafts without leaking unrelated data
- unit · passed · web/test/story-project.test.mjs :: story project rejects unsupported or malformed imports before replacing an existing draft
- integration · passed · server/test/studio-integration.test.mjs :: story HTTP resolves speakers before synthesis and merges real narration timelines
- integration · passed · web/integration/studio-workflows.test.mjs :: studio workflows: multi-role story submission preserves ordered voices and recovers failure without losing drafts
- integration · passed · web/integration/studio-workflows.test.mjs :: studio story projects: export retains role voice links and import requires confirmation without generating audio

## studio.reading

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/content-ingest.test.mjs :: split chapters on Chinese and markdown headings
- unit · passed · server/test/reader-progress.test.mjs :: reader progress persists per owner and content
- integration · passed · server/test/studio-integration.test.mjs :: reading HTTP imports chapters speaks stored text and persists owner scoped progress
- integration · passed · web/integration/reading.test.mjs :: studio reading: native playback selects Web Audio and stops without completing the chapter
- integration · passed · web/integration/reading.test.mjs :: studio reading: import, chapter playback, completion and late-response cancellation

## model.catalogue

选型元数据和浏览器展示；不验证实际模型性能或远端服务。

- unit · passed · web/test/model-selection-guide.test.mjs :: scene, category and text filters intersect without promoting candidates
- unit · passed · web/test/model-selection-guide.test.mjs :: unified audio models keep one identity across ASR and TTS filters
- integration · passed · web/integration/find-models.test.mjs :: model catalogue: intersect scenarios and categories, group variants, expose limitations

## client.layout

真实Chrome在320/390/640/768/980/1280宽度检查9入口，共54组合；非像素审美验收。

- unit · passed · web/test/voice-studio-launchpad.test.mjs :: voice studio view defaults and resolves safely
- integration · passed · web/integration/audit.test.mjs :: client layout: eleven tabs fit six widths and retain workbench and story state
- integration · passed · web/integration/studio-overview.test.mjs :: studio overview: core capabilities stay reachable through missing and failed readiness checks
- integration · passed · web/integration/studio-workflows.test.mjs :: studio workflows: five creation pages keep their primary controls reachable on short narrow screens

## client.environment

浏览器Native IPC为契约模拟；实际macOS进程、语音硬件和第三方密钥不在本测试内。

- unit · passed · test/lingora-environment.test.mjs :: cloud settings preserve existing values and accept only known service keys
- unit · passed · web/test/local-agent-status.test.mjs :: Gateway readiness does not imply backend readiness
- integration · passed · web/integration/native-first-run.test.mjs :: client environment: native speech works without credentials and saved keys are not echoed
- integration · passed · web/integration/local-agent-start.test.mjs :: client environment: native Agent startup failures allow retry and refresh health

## client.startup

模拟HTTP503和网络失败恢复，检查不重复启动、Agent与模型状态刷新、未保存配置保留。

- unit · passed · web/test/desktop-runtime.test.mjs :: reports ready only after every configured runtime component is ready
- integration · passed · web/integration/native-cold-start.test.mjs :: client startup: HTTP and network failure recover without losing configuration drafts
- integration · passed · web/integration/startup-recovery.test.mjs :: startup recovery: failed application bundle keeps a visible retry screen
- integration · passed · web/integration/startup-recovery.test.mjs :: startup recovery: a render exception shows recovery instead of an empty root

## client.agent-home

HTTP和WebSocket隔离；验证示例不提交、不清附件、记忆仅读取及失败重试，不能证明真实Agent完成任务或保存记忆。

- unit · passed · web/test/agent-experience.test.mjs :: agent experience distinguishes gateway readiness from unconfigured and failed local agents
- unit · passed · web/test/agent-experience.test.mjs :: agent examples contain editable prompts covering conversation files memory and knowledge
- integration · passed · web/integration/agent-home.test.mjs :: client Agent home: examples only fill drafts, preserve attachments and navigate capability entries
- integration · passed · web/integration/agent-home.test.mjs :: client Agent home: voice and task readiness stay separate and memory inspection is read-only with retry

## client.conversation

浏览器核验真实UI与WebSocket重试生命周期，音频组件使用可控采样数据；生产接入现有输入/播放AnalyserNode，未进行真实麦克风或模型发声端到端测量。

- unit · passed · web/test/conversation-status.test.mjs :: conversation status never labels disconnected or failed audio as ready
- unit · passed · web/test/conversation-status.test.mjs :: conversation status distinguishes ownership, connecting, capture, playback and silent thinking
- unit · passed · web/test/conversation-status.test.mjs :: waveform uses finite measured sample energy and remains flat without audio
- unit · passed · test/gateway-client-sdk.test.mjs :: reference Client preserves occupied denial and retries only after explicit restart
- unit · passed · web/test/conversation-status.test.mjs :: playback and barge-in follow measured audio rather than the server turn label
- integration · passed · web/integration/conversation-workspace.test.mjs :: conversation workspace: reconnect creates a fresh transport and short narrow layouts keep composer clear
- integration · passed · web/integration/conversation-workspace.test.mjs :: conversation audio panel: all connection states render consistently and only measured audio changes waveform
- integration · passed · server/test/gateway-client-handshake.test.mjs :: native-origin SDK client waits when occupied and connects after the previous client releases
- integration · passed · web/integration/conversation-workspace.test.mjs :: conversation workspace: occupied admission remains explicit and does not automatically retry
- integration · passed · web/integration/duplex-playback.test.mjs :: duplex hook: same-response chunks resume output and microphone and playback controls stay independent

## client.demos

本机随包文字/音视频和ZIP可读可下载；浏览器隔离API与WS，验证13场景说明及预览、失败重试、零自动任务、草稿/文稿保留和导航，不宣称真实模型或Agent任务已执行。

- unit · passed · web/test/demo-catalog.test.mjs :: demo scenarios cover every workspace with real bundled assets and explicit execution boundaries
- unit · passed · web/test/demo-catalog.test.mjs :: demo registration reference totals agree with the supplied CSV rather than record counts
- integration · passed · web/integration/demo-library.test.mjs :: client demos: every scenario previews real bundled assets and dialog keeps focus and scroll within narrow screens
- integration · passed · web/integration/demo-library.test.mjs :: client demos: filling conversation and appending narration preserve drafts without executing tasks
- integration · passed · web/integration/demo-library.test.mjs :: client demos: native preview decodes bundled audio and video while downloads preserve binary files

## client.header

隔离网关验证模式去重与默认偏好保留、真实音色匹配、未知音色、仅显式读取本机试听缓存及声音库跳转；320/390/768/1280设置布局及Escape焦点，不调用付费生成或麦克风。

- unit · passed · web/test/header-voice-state.test.mjs :: header provider choices deduplicate without replacing the follow-server preference
- unit · passed · web/test/header-voice-state.test.mjs :: header voice identity matches service and remote voice and only exposes a cached preview
- unit · passed · web/test/header-voice-state.test.mjs :: header does not present cascade voice as a realtime engine voice or trust remote preview URLs
- integration · passed · web/integration/conversation-header.test.mjs :: client header: compact settings preserve default preference, identify voices and stay accessible at every width

## client.library

隔离API验证慢响应时立即切换、错误/404/就绪、12组布局、对话草稿保留与人设只填草稿；资料实际检索能力由server集成单独覆盖。

- unit · passed · web/test/library-personas.test.mjs :: library starter personas have distinct tasks and explicit current-conversation boundaries
- integration · passed · web/integration/library-workspace.test.mjs :: client library: independent workspaces switch during slow requests and preserve drafts with safe persona examples

## client.voice-library

隔离网关覆盖隐藏指定音色、不影响近似姓名、默认标识、显式操作按钮、下载与删除、四宽布局；默认生效由server测试另验证。

- unit · passed · web/test/voice-gallery.test.mjs :: hidden voices stay out of every organized selector without changing source assets
- unit · passed · web/test/voice-gallery.test.mjs :: business selectors recommend one ready version per provider and name without merging unnamed voices
- integration · passed · web/integration/voice-library.test.mjs :: voice library: hidden profile stays out of selectors and explicit default controls fit small screens
- integration · passed · web/integration/voice-library.test.mjs :: voice selectors: story and workbench use one recommended real profile per voice
- integration · passed · web/integration/voice-library.test.mjs :: voice preview: loading can be cancelled or switched, playback errors surface and retry does not lock selection
- integration · passed · web/integration/voice-library.test.mjs :: voice preview native transport: cached media and download target the gateway instead of the app origin
- integration · passed · web/integration/voice-library.test.mjs :: voice preview: timeout leaves a clear retry action instead of permanent loading
- integration · passed · web/integration/vertical-mounted.test.mjs :: studio mounted library: successful mutations report refresh failure without offering duplicate deletion

## client.history

真实本机server持久化HTTP与隔离浏览器SDK恢复、会话草稿附件隔离、删除确认和409；不调用真实云模型或麦克风。

- unit · passed · server/test/conversation-management.test.mjs :: conversation removal seals late writes and restart while retaining task events
- integration · passed · server/test/conversation-management-http.test.mjs :: conversation HTTP lists reenters deletes and isolates persisted owner history
- integration · passed · web/integration/conversation-history.test.mjs :: conversation history: switching preserves isolated drafts and deletion respects confirmation and active tasks
- integration · passed · web/integration/conversation-history.test.mjs :: conversation history: callbacks from replaced transports cannot inject recovery, tasks, audio or errors
- integration · passed · web/integration/conversation-history.test.mjs :: conversation empty state: fresh and reset sessions keep the full title above the scroll boundary

## client.settings

Native IPC隔离模拟保存/失败草稿保留、安装状态、运行任务保护、重启失败重试及四导航响应式；不调用真实认证/安装或修改用户配置。

- unit · passed · test/lingora-environment.test.mjs :: desktop Agent settings persist in asset directory and reread without exposing credentials
- integration · passed · web/integration/global-settings.test.mjs :: global settings: category switch search and agent save stay on a 3-pane shell

## media.autosubs

真实 HTTP / FFmpeg / 隔离 CLI 子进程与浏览器；模型输出 fixture；未下载模型或连接剪辑软件。

- unit · passed · server/test/autosubs-transcription.test.mjs :: AutoSubs missing CLI and unverified model are explicit without downloading
- unit · passed · server/test/autosubs-transcription.test.mjs :: AutoSubs real child process preserves sentence speaker and word timestamps
- unit · passed · server/test/autosubs-transcription.test.mjs :: AutoSubs real child process cancellation and malformed output remain failures
- unit · passed · web/test/transcription-export.test.mjs :: subtitle edits validate timing and VTT exports edited text
- integration · passed · server/test/autosubs-http.test.mjs :: AutoSubs HTTP cancellation terminates isolated CLI and cannot be invoked by another owner
- integration · passed · web/integration/autosubs.test.mjs :: AutoSubs UI checks prerequisites cancels and exports corrected timed subtitles

## ui.design-system

隔离浏览器覆盖11个工作室页面、对话/资料/设置和3种弹层，在5个宽度核对控件计算尺寸及溢出；不调用真实生成服务，动态内容交互由其他能力用例验证。

- unit · passed · web/test/ui-control-tokens.test.mjs :: locked UI control tokens keep one scale and consume only defined design tokens
- unit · passed · web/test/ui-control-tokens.test.mjs :: control final layer includes portals all interaction states and explicit structural exclusions
- unit · passed · web/test/voice-studio-launchpad.test.mjs :: voice studio view defaults and resolves safely
- integration · passed · web/integration/design-system.test.mjs :: design system: studio home starts by default and all workspaces and dialogs obey responsive control tokens
- integration · passed · web/integration/design-system.test.mjs :: design system: header new conversation and microphone enter dialogue from default studio home without losing workbench draft
- integration · passed · web/integration/populated-workbench.test.mjs :: populated workbench: voice rows preserve hierarchy and exclusive local selection at every screen width
- integration · passed · web/integration/first-screen-workbench.test.mjs :: workbench first screen: populated voice selection editor and generation stay reachable without page scrolling

## client.local-resources

浏览器隔离接口覆盖手动文件/目录授权、失败保稿、撤销、有效期、资源引用不自动发送与撤销阻止提交；768×560授权底栏及关闭焦点双引擎核验，不访问真实本机文件。

- unit · passed · server/test/local-resources.test.mjs :: local resource grants enforce ownership, revoke, traversal, symlink and changed-root boundaries
- unit · passed · web/test/native-gateway-origin.test.mjs :: native gateway transport preserves loopback development origin and packaged app gateway
- integration · passed · web/integration/local-resources.test.mjs :: local resources: manual file and folder grants revoke safely and failed saves retain draft with visible confirmation controls
- integration · passed · web/integration/local-resources.test.mjs :: local resources composer: selecting a grant never sends automatically and revoked resources block submission
- integration · passed · web/integration/local-resources.test.mjs :: local resources App: global settings navigation opens the actual resource grant screen
- integration · passed · web/integration/local-resources.test.mjs :: local resources: network failures use Chinese guidance and retry recovers without granting access

## client.voice-diagnostics

真实设置日志入口隔离API核验过滤、复制导出、暂停和隐藏停轮询、错误保留与重试，空数据不伪造耗时；不执行真实音频或访问用户日志。

- unit · passed · server/test/voice-diagnostics.test.mjs :: voice diagnostics redact payloads, isolate owners, bound retention and measure explicit stages
- integration · passed · web/integration/voice-diagnostics.test.mjs :: voice diagnostics: actual settings entry filters copies and exports only current safe records across narrow layouts
- integration · passed · web/integration/voice-diagnostics.test.mjs :: voice diagnostics: pause and inactive views stop polling while offline retry retains records and empty state never invents timings

## media.transcription

真实HTTP上传、FFmpeg与ffprobe处理临时媒体，生产编排器和产物下载；ASR/翻译/TTS供应商使用fixture，不代表真实模型质量。

- unit · passed · server/test/media-transcription.test.mjs :: aligned transcription adapter normalizes timed segments
- unit · passed · web/test/transcription-export.test.mjs :: subtitle layout wraps sentence-only text without inventing cue timestamps
- unit · passed · web/test/transcription-export.test.mjs :: subtitle layout splits only at actual word times and retains speaker and text
- integration · passed · test/integration/media.test.mjs :: media.transcription HTTP upload uses real FFmpeg and returns text without LLM or TTS
- integration · passed · web/integration/transcription.test.mjs :: studio transcription: upload, poll, export TXT and SRT, retain results and recover failure
- integration · passed · web/integration/studio-workflows.test.mjs :: studio transcription: dropping and removing a local sample never uploads before explicit submission

## media.dubbing

真实HTTP上传、FFmpeg与ffprobe处理临时媒体，生产编排器和产物下载；ASR/翻译/TTS供应商使用fixture，不代表真实模型质量。

- unit · passed · server/test/media-synthesis.test.mjs :: segment synthesis options cannot replace task output paths or segment text
- unit · passed · server/test/media-remux.test.mjs :: remux adapter maps original video and synthesized audio safely
- unit · passed · server/test/media-job.test.mjs :: MediaJob supports skipping optional phases and resuming failed phases
- integration · passed · test/integration/media.test.mjs :: media.dubbing HTTP pipeline downloads a playable remux and recovers after ASR failure
- integration · passed · web/integration/media-providers.test.mjs :: studio dubbing: provider selection excludes incompatible and draft voices
- integration · passed · web/integration/media-providers.test.mjs :: studio dubbing: result fetch recovers and exports a local blob instead of relative API media URLs
- integration · passed · web/integration/vertical-mounted.test.mjs :: studio mounted dubbing: selected media and primary action fit four short viewports without automatic uploads
- integration · passed · web/integration/vertical-mounted.test.mjs :: studio mounted dubbing: completed output survives a failed replacement and late polling cannot revive cancellation
