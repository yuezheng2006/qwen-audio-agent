# Apple Silicon 音频运行层与实时语音流水线

核实日期：2026-09-08。原帖与引用帖已通过 agent-reach / OpenCLI 只读现有会话获取，证据临时文件 `/tmp/berryxia-thread.json`；未读取浏览器 Cookie、未登录、未安装模型。

**结论：MLX-Audio 补“本机听说”，Speech-to-Speech 提供“实时流水线”参考，聆界继续用现有 Gateway 连接语音与任务、记忆、资料。它们不是新的 Local AI Agent。**

## 原帖说了什么

[berryxia 原帖](https://x.com/berryxia/status/2063301957385867652)发布于 2026-06-06，转述 [Prince Canuma 发布帖](https://x.com/Prince_Canuma/status/2063284707186319860)。引用帖短链最终指向 [MLX-Audio 官方仓库](https://github.com/Blaizzy/mlx-audio)。这是 **v0.4.4 的历史发布**，不是本次调查日的最新版本声明。

[官方 v0.4.4 release](https://github.com/Blaizzy/mlx-audio/releases/tag/v0.4.4)逐项印证了新增音频模型、服务接口与修复：

| 类别 | 原帖列举 | 核实后的用途与边界 |
|---|---|---|
| 声音生成 | VoxCPM2、MOSS-TTS/TTSD/1.5、Higgs v3、Miso、Dramabox、Irodori v3 | 朗读、声音设计、克隆、多角色；模型支持不等于每项都适合低延迟会话 |
| 声音识别 | Mega-ASR、Nemotron 3.5、Granite、Fun-ASR-Nano、Cohere | 识别、长音频、流式；语言与延迟逐模型核对 |
| 前处理与编码 | Silero、FSMN、Step-Audio 2 codec | 语音边界检测、音频编码；不是语义推理或完整 Agent |
| 统一服务 | response_format、voices、词时间戳、服务端 VAD | 让客户端发现声音、请求格式化识别、处理轮次；兼容能力应逐端点检查 |

原帖“Cohere 长转录提速 1.7 倍”对应特定实现改进，不能推广成所有模型或所有 Mac 的性能。“VoxCPM2 2B”指模型参数规模，不是“2B 语言库”。发布中也包含中文分词、短音频播放挂起、流式路由预加载等实用修复。[发布记录](https://github.com/Blaizzy/mlx-audio/releases/tag/v0.4.4)

## 核心技术，按场景选

下表是**我们的选型建议**，不是原帖作者的结论，也不表示已安装。

| 用户场景 | 优先技术路线 | 候选技术 | 选型时必须分清 |
|---|---|---|---|
| 中文随口对话 | 低延迟 VAD + 中文 ASR + 增量 TTS | MLX-Audio、Qwen3-ASR、Nemotron streaming、Qwen3-TTS | 有 `stream` 参数不等于麦克风增量识别；必须测首字、首音、打断 |
| 嘈杂/远场语音 | 音质路由到鲁棒识别路径 | Mega-ASR 的 quality router + LoRA | 干净音频走基础权重，劣化音频走适配权重；当前转换要求 dense bf16，不能假设通用4bit可用 |
| 长会议/字幕 | 长音频分段识别 + 时间戳/对齐 | Cohere、Whisper、Forced Aligner | 词级时间戳不是说话人分离；长文件吞吐不是实时首字延迟 |
| 故事/有声读物 | 角色音色 + 分章任务 + 可恢复产物 | MOSS-TTSD、VoxCPM2、Higgs、Qwen3-TTS | 高音质/表现力与低延迟是不同目标；整书章管理由工作流负责 |
| 离线/隐私优先 | 本地 STT + 本地 LLM + 本地 TTS | MLX-Audio + MLX LM / llama.cpp | 三段都本地且资源已缓存才是离线；首次下载、内存与模型许可需单独核对 |
| 低配置但要强推理 | 本地听说 + 云端 LLM/任务 Agent | 本地音频运行层 + 现有 Gateway | 可让原始音频留本机，但转写、历史、资料片段仍可能发送云端 |
| 多客户端/机器人 | 标准实时事件 + 流式管线 + 取消控制 | Speech-to-Speech 的 WS/WebRTC 接口 | 协议核心子集不是完整 OpenAI 等价，也不等于端到端全双工模型 |

[MLX-Audio 模型表](https://github.com/Blaizzy/mlx-audio#supported-models)、[Mega-ASR v0.4.4 实现说明](https://github.com/Blaizzy/mlx-audio/blob/v0.4.4/mlx_audio/stt/models/mega_asr/README.md)、[Nemotron streaming 说明](https://github.com/Blaizzy/mlx-audio/blob/v0.4.4/mlx_audio/stt/models/nemotron_asr/README.md)。Nemotron 的 cache-aware 流式编码与右侧上下文可调，延迟与识别精度有取舍；本文没有本机性能实测。

## Hugging Face Speech-to-Speech：值得参考哪里

用户指定的 [官方仓库](https://github.com/huggingface/speech-to-speech)当前定位是可替换的 VAD → STT → LLM → TTS 流水线。官方 README 给出 Apple Silicon、NVIDIA 全本地及本地语音配云 LLM 三类配置；运行语音服务和运行语言模型是两项独立选择。

| 技术 | 源码证据 | 对聆界的建议 |
|---|---|---|
| 各段独立线程与队列 | `s2s_pipeline.py` 构造多个 typed Queue、handler chain、ThreadManager | 保持现有模块边界，按 ASR/LLM/TTS 测时和替换，避免绑死整套模型 |
| generation 取消 | `cancel_scope.py` 递增 generation 并丢弃旧输出 | 对照审计现有 CancelScope；重点回归取消后旧音频不得重新播放 |
| 语义轮次判断 | `SpeculativeTurnTracker` 记录 revision、提交/重开和等待窗口 | 可研究“用户只是停顿”与“已经说完”的差异；预测结果先隔离，续说后作废旧版本 |
| Realtime 核心接口 | WS/WebRTC，文字/音频增量、工具事件、取消 | 接入要做事件映射；`conversation.item.truncate` 是兼容接受的 no-op，不能宣称完整协议等价 |
| 可控离线配置 | 精选 backend + 缓存模型和 Smart Turn 资源 | 模型管理页明确“已下载/已加载/可运行”，不要把目录里有名字当作就绪 |

源码：[流水线](https://github.com/huggingface/speech-to-speech/blob/main/src/speech_to_speech/s2s_pipeline.py)、[取消控制](https://github.com/huggingface/speech-to-speech/blob/main/src/speech_to_speech/pipeline/cancel_scope.py)、[预测轮次](https://github.com/huggingface/speech-to-speech/blob/main/src/speech_to_speech/pipeline/speculative_turns.py)、[实时协议与打断设计](https://github.com/huggingface/speech-to-speech/blob/main/src/speech_to_speech/api/openai_realtime/README.md)。

**中文与流式两个容易误判的点：** 默认 Parakeet TDT v3 面向 25 种欧洲语言，中文入口应另选中文适用 STT；不能照抄默认链就宣称中文开箱即用。OmniVoice 当前 handler 先拿完整 utterance，再切 PCM block，首块仍需等待整句合成。[README](https://github.com/huggingface/speech-to-speech#multi-language-support)、[OmniVoice handler](https://github.com/huggingface/speech-to-speech/blob/main/src/speech_to_speech/TTS/omnivoice_handler.py)

## 与聆界现状一一对应

| 能力层 | 当前本仓库 | 本次参考如何用 |
|---|---|---|
| 实时级联与打断 | `server/src/voice/cascade/session.mjs` 已使用 CancelScope、轮次与记忆检索 | 保留，不另建重复“语音 Agent”；补兼容与边界验收 |
| 本地 HTTP TTS | `local-http-tts.mjs` 当前请求 `stream:false` 后读完整音频 | 接 MLX 前先适配具体响应格式；不能提前标为真流式 |
| 任务/工具与记忆 | Gateway + Local AI Agent 是产品主线 | 音频层提供听说，任务仍通过现有 Agent 入口 |
| MLX-Audio / HF S2S | 本次未安装权重、未接通服务，属于调研候选 | 建议先增加独立本地音频 sidecar 验证；避免同时替换客户端与整条管线 |

## 小石头配图方案（可直接交给绘图任务）

**图一：从一句话到办好事。** 横向三段。左边人拿麦克风说话；中间一个“本机连接站”，上方路径是“听清 → 理解 → 回答”，下方路径是“计划 → 工具 → 结果”；右边返回声音和文件卡片。一个小记忆抽屉接在理解与计划之间，一摞资料书接在理解旁。用虚线小云表示“可选云服务”；实线保留本地路径。全图文字不超过八个短标签，不画具体模型或 Agent 品牌。

**图二：同样的声音，不同的任务。** 四格场景卡：实时对话（耳机+短声波）、长音频（长录音带+字幕）、声音创作（书+多角色气泡）、本地协作（电脑+工具+记忆抽屉）。每格只保留“快响应 / 准确对齐 / 音色表现 / 可控执行”一个关键词。底部一条“本地 / 混合 / 云端”的三档开关，表示部署选择独立于用途。技术名留在配图外的选型表，图里不堆模型名单。

飞书主文建议两图加一张精简选型表；本页作为证据附录，不整段搬入视觉主文。
