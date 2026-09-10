# 聆界能力测试 · unit

passed · 20 项能力 · 154/154 个通过事件

映射能力测试；仅当前运行阶段有效。未调用真实云模型，不证明所有程序路径无误。HTTP/WS/浏览器及模型fixture具体边界见每条能力。

| 能力 | 状态 | 单元 | 集成 |
|---|---|---|---|
| realtime.cascade · 语音级联与流式输出 | passed | passed, passed | 本次未运行 |
| realtime.interrupt · 打断、取消与后续恢复 | passed | passed, passed | 本次未运行 |
| agent.local · 本地 Agent 进程与会话 | passed | passed, passed | 本次未运行 |
| agent.permissions · 权限归属与拒绝 | passed | passed, passed | 本次未运行 |
| memory.context · 当轮语音记忆 | passed | passed, passed | 本次未运行 |
| knowledge.retrieval · 本地知识检索与重建 | passed | passed, passed | 本次未运行 |
| client.recovery · 客户端协议断线回放 | passed | passed | 本次未运行 |
| studio.workbench · 工作台配音 | passed | passed, passed | 本次未运行 |
| studio.library · 声音库收藏、标签、试听与下载 | passed | passed, passed | 本次未运行 |
| studio.design · 声音设计与审核 | passed | passed, passed | 本次未运行 |
| studio.clone · 声音克隆与切换 | passed | passed | 本次未运行 |
| studio.story · 多角色故事 | passed | passed, passed | 本次未运行 |
| studio.reading · 读物导入、朗读与进度 | passed | passed, passed | 本次未运行 |
| model.catalogue · 模型库类别、场景、变体与能力边界 | passed | passed, passed | 本次未运行 |
| client.layout · 九入口响应式与草稿状态保留 | passed | passed | 本次未运行 |
| client.environment · 本机语音、配置密钥及Agent启动恢复 | passed | passed, passed | 本次未运行 |
| client.startup · 冷启动轮询及连接状态自动恢复 | passed | passed | 本次未运行 |
| client.agent-home · 双Agent首页、示例草稿、能力导航与记忆只读查看 | passed | passed, passed | 本次未运行 |
| media.transcription · 音视频转录与字幕 | passed | passed | 本次未运行 |
| media.dubbing · 视频配音、混流与失败恢复 | passed | passed, passed | 本次未运行 |

## realtime.cascade

真实级联 WebSocket、VAD、生产 ASR/TTS 适配器和 LLM SSE 跨本地端口；供应商是受控协议服务器，未评价真实语音识别质量或云可用性。

- unit · passed · server/test/cascade-session-audio.test.mjs :: a spoken turn flows: speech events, transcript, then a model response
- unit · passed · server/test/cascade-llm-adapter.test.mjs :: assembles a tool call streamed across multiple chunks

## realtime.interrupt

集成显式 response.cancel、活动 TTS 连接与下一次文本回复；真人抢话/扬声器回声由单元场景覆盖，未做麦克风硬件端到端。

- unit · passed · server/test/cascade-cancel-late-audio.test.mjs :: late TTS audio after barge-in cancel is not emitted
- unit · passed · server/test/cascade-barge-in.test.mjs :: session cancels after sustained non-backchannel partial

## agent.local

生产 AcpProcessClient 启动隔离 Node 子进程，经真实 NDJSON 标准流协商会话、权限与流式消息；未启动 Claude Code/Codex 等真实付费后端，不代表全 Gateway 委派任务已端到端验收。

- unit · passed · server/test/acp-process-client.test.mjs :: keeps session object identity stable across re-registration
- unit · passed · server/test/agent-client-selection.test.mjs :: AgentClient owns exactly one injected backend instance

## agent.permissions

批准和拒绝均经进程协议往返，并核验 Session owner；工具执行为受控 fixture，不读写用户文件。

- unit · passed · server/test/session-permission-policy.test.mjs :: keeps automatic permission scoped to one owner and frontend session
- unit · passed · server/test/task-authorization.test.mjs :: resolves authorization without mutating the pending request

## memory.context

生产 VoiceMem 检索器使用真实本地 HTTP 请求，检查 session/turn、返回事实、取消及下一轮不泄漏；不测试真实向量/情绪模型与上游尚未合并的记忆写入。

- unit · passed · server/test/voicemem-turn-context.test.mjs :: stale partial requests are cancelled and short partials do not query
- unit · passed · server/test/cascade-turn-context.test.mjs :: prefetches on partial and reuses the current-turn result without mutating instructions

## knowledge.retrieval

真实临时 Markdown 文件、生产本地 provider ingest/search、新实例重建及不同知识库隔离；不覆盖尚未合并 LightRAG 或远程 RAG 服务。

- unit · passed · server/test/knowledge-local.test.mjs :: chunks markdown by headings
- unit · passed · server/test/knowledge-runtime.test.mjs :: keeps model request fields separate from trusted Gateway context

## client.recovery

生产协议 Session 与 ReplayBuffer 经两个实际 WebSocket 连接协商并回放遗漏任务；夹具模拟 Gateway 的传输胶水，不等同桌面 UI/完整 Gateway 进程重启。

- unit · passed · server/test/gateway-client-protocol-session.test.mjs :: shares a bounded Task replay cursor across protocol connections

## studio.workbench

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-narrate.test.mjs :: splitNarrationText splits on sentence endings
- unit · passed · server/test/voice-narrate.test.mjs :: synthesizeNarration builds monotonic alignment with join pauses

## studio.library

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-profile-gallery.test.mjs :: store defaults favorite/tags and patch persists without status change
- unit · passed · server/test/voice-profile-gallery.test.mjs :: list and gallery helpers filter favorite tag and q

## studio.design

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-design.test.mjs :: design uses verified CosyVoice model and stores a pending voice before review
- unit · passed · server/test/voice-design.test.mjs :: malformed or denied provider responses never create a usable voice

## studio.clone

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-studio-service.test.mjs :: clone preset with mock provider then confirm persists voice

## studio.story

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/voice-story.test.mjs :: mergeStoryNarrations creates one timeline with speaker labels
- unit · passed · server/test/voice-story.test.mjs :: synthesizeStory rejects incomplete segments

## studio.reading

真实 loopback HTTP + production routes/services/stores; 云端语音合成与供应商传输使用确定性 fixture；不声明真实模型质量、付费 API 或桌面 UI 已端到端通过。

- unit · passed · server/test/content-ingest.test.mjs :: split chapters on Chinese and markdown headings
- unit · passed · server/test/reader-progress.test.mjs :: reader progress persists per owner and content

## model.catalogue

选型元数据和浏览器展示；不验证实际模型性能或远端服务。

- unit · passed · web/test/model-selection-guide.test.mjs :: scene, category and text filters intersect without promoting candidates
- unit · passed · web/test/model-selection-guide.test.mjs :: unified audio models keep one identity across ASR and TTS filters

## client.layout

真实Chrome在320/390/640/768/980/1280宽度检查9入口，共54组合；非像素审美验收。

- unit · passed · web/test/voice-studio-launchpad.test.mjs :: voice studio view defaults and resolves safely

## client.environment

浏览器Native IPC为契约模拟；实际macOS进程、语音硬件和第三方密钥不在本测试内。

- unit · passed · test/lingora-environment.test.mjs :: cloud settings preserve existing values and accept only known service keys
- unit · passed · web/test/local-agent-status.test.mjs :: Gateway readiness does not imply backend readiness

## client.startup

模拟HTTP503和网络失败恢复，检查不重复启动、Agent与模型状态刷新、未保存配置保留。

- unit · passed · web/test/desktop-runtime.test.mjs :: reports ready only after every configured runtime component is ready

## client.agent-home

HTTP和WebSocket隔离；验证示例不提交、不清附件、记忆仅读取及失败重试，不能证明真实Agent完成任务或保存记忆。

- unit · passed · web/test/agent-experience.test.mjs :: agent experience distinguishes gateway readiness from unconfigured and failed local agents
- unit · passed · web/test/agent-experience.test.mjs :: agent examples contain editable prompts covering conversation files memory and knowledge

## media.transcription

真实HTTP上传、FFmpeg与ffprobe处理临时媒体，生产编排器和产物下载；ASR/翻译/TTS供应商使用fixture，不代表真实模型质量。

- unit · passed · server/test/media-transcription.test.mjs :: aligned transcription adapter normalizes timed segments

## media.dubbing

真实HTTP上传、FFmpeg与ffprobe处理临时媒体，生产编排器和产物下载；ASR/翻译/TTS供应商使用fixture，不代表真实模型质量。

- unit · passed · server/test/media-remux.test.mjs :: remux adapter maps original video and synthesized audio safely
- unit · passed · server/test/media-job.test.mjs :: MediaJob supports skipping optional phases and resuming failed phases
