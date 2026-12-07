# 聆界语音模型选型手册

更新时间：2026-11-04。目录依据：官方模型卡 / README、当前项目适配器和用户提供的候选清单。官方性能数据尚未在这台 Mac 复现，目录收录不等于安装或验收完成。

## 先按场景选择

| 场景 | 优先评估 | 当前限制 |
| --- | --- | --- |
| 原生实时语音对话 | 已接入的 Qwen Realtime；豆包作为对照候选 | 不能把端到端语音直接拆作独立 ASR / TTS；全双工未实测 |
| 可替换部件的实时级联 | Qwen 流式 ASR 或有道 R2T2 → Qwen Flash → Qwen / MiniMax / Fish 云端 TTS | 已有对应接口，不代表已测延迟；需要用户的服务配置 |
| 方言 / 噪声 / 混说识别 | Qwen3-ASR、FireRedASR2、Hojo；轻量粤语识别看 Audio8-ASR | 当前 FireRed / Hojo / faster-whisper 适配为句末转写；方言识别与方言合成分开 |
| 语音助手 / ASR 前的降噪 | NemotronLabs RE-USE（MLX-Audio）、ZipEnhancer 16k、FRCRN 16k；48k 实时近场看 DFSMN ANS | 降噪是 ASR 前处理候选，不是新 ASR；未接入客户端；过强降噪可能伤音色克隆样本 |
| 实时通话 / 扬声器回声 | JAEC 16k（可解释 TDE+LP）；存量对照 DFSMN AEC 16k | macOS 对话路径默认仍走 CoreAudio AEC；JAEC 需远端参考、仅线性回声、无 NLP；未接入 |
| 多人会议 / 访谈抢话分离 | FLASepformer（FLA-T-SepReformer / FLA-TFLocoformer）；存量对照 MossFormer2 8k | 8k 双说话人、非流式整段推理；FLA 权重 CC BY-NC；输出说话人顺序不固定；未接入 |
| 本地轻量链路 | Audio8 ONNX / ANE、MiniCPM5-2B GGUF / MLX、Audio8 TTS INT4 | 这是组合评估方向，不是已交付的一键离线方案；iOS ANE 不等于 Mac 支持 |
| 流式本地 TTS | Qwen3-TTS、Breeze、FireRedTTS2、Fish Speech、VibeVoice-Realtime、Audio8 TTS | 官方能力、运行后端与项目实际适配分别验证；Breeze / FireRed 当前适配仍非流式 |
| 多人故事 / 长音频 | FireRedTTS2；VibeVoice 长音频模型作为研究参考；云端 MiniMax / ElevenLabs 盲听对照 | 原 VibeVoice-TTS 代码已移除；不能与 Realtime-0.5B 混用能力结论 |
| 整书制作 | 参考 Qwen Audiobook Converter 的分块、缓存、重试、合并 | 不是新模型；章节、续跑、M4B 在上游路线图，中文切分和缓存失效需重做 |
| 带记忆的对话 | 现有 VoiceMem TurnContextRetriever 桥 | 只做当前轮检索，不重复 ASR/VAD；不通过桥自动 ingest / 重复持久化 |
| 口述需求整理 | Ling Studio 托管 Ming-3.0-audio-flash | GUI 上传 WAV / MP3 后输出转录、待办、暂缓、边界、未来灵感与待确认项；音频发送到百灵平台，不在本地推理；结果需人工复核 |

## 统一比较口径

- 原生实时对话、流式 ASR、流式 TTS、全双工是四项独立能力。句末才回调 onPartial 并不是真正增量识别；下载完整音频再分块播放也不等于流式生成。
- 级联位置：ASR 听写，LLM 推理 / 工具调用，TTS 发声；VoiceMem 提供上下文检索，整书工具负责编排。统一音频模型在多个角色筛选下共用同一条目。
- 本地要区分：开放权重、可自托管、Mac 可运行、iPhone ANE、已安装、已实测。参数量须注明解码器 / 音频编码器 / Codec 的范围。
- TTFA / TTFT 是首音频 / 首文本等待；测量须记录冷启动或预热、硬件、并发与输入长度。RTF 统一定义为处理耗时 / 音频时长；某些上游文档使用相反定义，必须先归一化。
- 模型、服务和工作流分开统计；ANE、ONNX、INT8、INT4 合并为部署变体。同规模不同检查点只按发布家族分组，不声称权重等价。
- 当前只保证已核对的资料与代码行为；没有本机性能对照结果，也没有自动下载这些大型模型或切换默认引擎。

## 新增材料的关键修正

1. Audio8-ASR-0.1B 的解码器约 0.104B，端到端约 0.324B。ARK-ASR-0.6B / 3B 也不包含全部音频组件。
2. Audio8 TTS Preview 0.1B 约 170M 主模型 + 120M Codec；同规模 ONNX INT8 卡片给的是约 100M 主模型，许可也不同。必须按实际下载版本核验。
3. GPA 是 General Purpose Audio，覆盖多种音频任务；GPA-v1.5 原生路径的声音转换仍是规划项。用户清单的 1B 与当前模型卡评测表的 0.6B 不一致，参数口径待确认。
4. Breeze 的 <40ms TTFA 与 RTF 0.32 来自 H100 预热快路径；普通推理约 7.7GiB / 建议 12GB GPU，快路径约 14.4GiB / 建议 24GB GPU。权重、衍生物和自托管输出限研究 / 非商业。
5. MiniCPM5-2B 的正式发布及 GGUF / MLX 已获官方 README 确认。榜单排名不是本机对话性能；未独立复现。
6. VibeVoice 90 分钟 / 4 人属于长音频 TTS；官方已移除该 TTS 代码。Realtime-0.5B、ASR-7B、ASR-Streaming、ASR-BitNet 是不同部署路线。
7. Fish Speech 当前仓库使用 FISH AUDIO RESEARCH LICENSE；不能继承云端 Drama 3 的已配置状态或使用条件。
8. Qwen Audiobook Converter 默认 English / Ryan。代码按英文标点和空格词数切分，中文长段可能无法正确拆开；缓存键未纳入语言、模型版本、指令和参考音频内容哈希。不能把缓存命中当作可靠持久化续跑。
9. NVIDIA NemotronLabs RE-USE（9.6M，多语言通用语音增强）已由 MLX-Audio 支持，可在 Apple Silicon 上纳入本地对照；上游基准来自 URGENT 2025，不能代替嘈杂 K 歌实测。模型说明对重叠语音的目标是保留主说话人、抑制其他说话人，需确认是否会损伤合唱 / 伴唱中的目标人声。权重为 OpenMDW-1.1，按其条款评估使用。
10. 阿里通义实验室 2026-09 补齐「降噪 / 回声 / 抢话分离」前端组合：新发 FLASepformer 与 JAEC 16k，连同既有 ZipEnhancer、DFSMN ANS 48k、FRCRN、MossFormer2、DFSMN AEC 共 7 个 ModelScope 模型。降噪 ≠ 回声消除 ≠ 说话人分离；场景组合见上表，不能把七件套当成已接入的聆界前端。
11. FLASepformer 权重为 CC BY-NC 4.0（非商用）；JAEC / ZipEnhancer / FRCRN / MossFormer2 / DFSMN ANS 模型卡为 Apache 2.0。JAEC 仅 TDE+线性 LP，不含非线性残余抑制；原生库支持 macOS Arm64、Linux x86-64、Windows x86-64，不含 Linux Arm64 / Android / iOS。
12. FLA-SepReformer-B（Libri2Mix-100）与 FLA-TFLocoformer-M（Libri2Mix-360）是不同检查点；`damo/` 与 `iic/` 在 ModelScope 上为同族别名，选型时按实际下载 ID 记录。当前 pipeline 整段加载，不是流式分离。
13. 网易有道 Confucius4-R2T2（2026-09-16 开源）是基于 Qwen3-ASR 的真流式识别：160ms 出字、已提交文本只增不改。已接入独立级联 STT adapter，不替换默认百炼 ASR。自部署绑 NVIDIA + vLLM，Mac 不能跑；权重同时在 ModelScope。代码 Apache-2.0，权重走网易模型许可。
14. inclusionAI Ming-3.0 家族（2026-10-19 开源，MIT）有 5 个权重。TTS：`Ming-3.0-tts-0.5B` 为 Qwen2.5-0.5B Dense 骨干，加 DiT patch head 与音频 tokenizer；`Ming-3.0-tts-tiny` 为 Ling V3 MoE（7.9B 总参 / 1.3B 激活），生成头相同，并支持多人对话。语言为中、英、德、西、法、韩、日，方言为川渝话与粤语；能力包括克隆、文本声音设计、情绪与节奏控制。Seed-TTS WER：0.5B 中文 0.800% / 英文 1.584%，Tiny 中文 0.820% / 英文 1.666%；Tiny 说话人相似度更高，0.5B 内容准确率略好。官方仓库写明 Tiny 输出 44.1kHz，0.5B 采样率以检查点为准。Audio：`Ming-3.0-audio-flash` 为 MoE 126B 总参 / 6.5B 激活，`Ming-3.0-audio-tiny` 为 MoE 9.3B 总参 / 2.7B 激活；结构是音频编码器 + 投影层 + MoE 语言模型，可选 Talker 做口语回答。覆盖中英口音与方言，以及语音、环境声和音乐，可用于长录音分析、问答与音频推理。非思考模式 MMAU Flash/Tiny 82.00/75.90，VoiceBench 86.74/74.29。ASR：`Ming-3.0-asr-tiny` 为 Ling-tiny-v3 + 音频编码器，8.6B 总参 / 2B 激活；中英，15 个方言测试集，支持热词与前文。官方平均错误率中文 3.55、英文 3.99，同表 Qwen3-ASR-1.7B 为 3.66 与 4.63；Ming 只在这两个均值上更低。级联已接入 `ming` STT / TTS sidecar。目录里的 integrated 只表示 sidecar，不表示这台 Mac 已安装或可以运行，也不是 ModelScope 托管推理。声音工作室的克隆服务列表不含 Ming。
15. Fish Audio Drama 3（`fishaudio/drama-3` / `fishaudio/drama-3-int4`，35B-A3B MoE，Fish Audio 社区许可）支持最多 16 角色标签（`<|speaker:0|>`…`<|speaker:15|>`）、点级表情控制（`[sighs]`、`[laughs]`、`[whisper]`）与基于 `previous_takes` 的上下文增量修音；在 SGLang-Omni 单 H200 单流下 TTFA p50 为 88.9ms（<100ms），INT4 量化版将模型权重从 37.0GB 降至 20.8GB。已同时支持 Fish 云端 `/v1/tts` 与自托管 SGLang-Omni `/v1/audio/speech` 流式输出。另有独立 ComfyUI CUDA 支线尝试降低显存门槛，见下文；它不属于 K 歌 ASR / 降噪流程。
16. Drama TensorFold（`plotarmordev/drama-tensorfold`，代码 Apache-2.0）是同一份 Drama 3 权重的 TensorFold CUDA 引擎，不是第二个模型，也不是 SGLang-Omni。可调用契约是 `POST http://127.0.0.1:18793/v1/audio/speech`，模型 ID `fishaudio/drama-3`；只接受 `input`、`voice`、`references`（转写加 `vq_codes`）、`response_format` 和 `stream`。用 `CASCADE_TTS_PROVIDER=tensorfold` 走现有 Fish 路径。运行要求 Linux、CUDA 13、GB10，这台 Apple Silicon Mac 不能跑，也不会下载权重。
17. Qwen-Audio-3.1 里已经能调用的官方 ID：`qwen-audio-3.1-asr-flash-streaming`、`qwen-audio-3.1-asr-flash-message`、`qwen-audio-3.1-asr-flash`、`qwen-audio-3.1-asr-flash-filetrans`、`qwen-audio-3.1-tts-flash`、`qwen-audio-3.1-tts-next`、`qwen-audio-3.1-realtime-plus`。ASR-Next 只有技术报告，百炼没有模型 ID，只登记不调用。filetrans 是带时间戳和说话人的文件转写，官方表写明不支持情感识别。实时模型此前已经接入。

## 尚未解决的材料

- X 帖子 https://x.com/wquguru/status/2096013016429211791：twitter-cli TLS 失败，Jina 返回 403，本轮浏览器不可用；未读正文，不能分析或归属它的观点。
- 豆包：已纳入 ASR / TTS / 实时服务候选；具体版本、方言清单、接口权限仍需核验。Seed-OSS 是另一个开放语言模型，不等同于豆包语音服务。
- 多数模型仍未在目标硬件测试。官方推荐、项目适配与本机就绪不得合并为“可用”。
- 阿里语音增强七件套：模型卡已核对 · 2026-09-10；未在本机接入或测延迟。社区推文 [AIGCLINK](https://x.com/aigclink/status/2097869858570719468) 只作线索，不以推文数字替代模型卡。

## 每项模型 / 服务的选型档案
### MiniCPM5-2B

- 类别：语言模型；候选，尚未接入。
- 特点：官方已发布的 2B 语言模型，面向本地助手、工具调用与资源受限场景。
- 适合评估：本地部署、级联组合、轻量端侧。
- 实时性：本机首字延迟、持续生成速度与工具调用仍待测
- 部署：官方已提供 BF16 / GGUF / MLX 等发布变体
- 方言：文本语言模型，不直接识别或合成语音
- 限制：可评估为端侧推理脑；2B 参数不等于运行内存只有 2GB。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/OpenBMB/MiniCPM)

型号 / 部署变体：

- GGUF：[openbmb/MiniCPM5-2B-GGUF](https://huggingface.co/openbmb/MiniCPM5-2B-GGUF)
- MLX：[openbmb/MiniCPM5-2B-MLX](https://huggingface.co/openbmb/MiniCPM5-2B-MLX)

### Qwen Audio ASR

- 类别：语音识别；项目已有适配。
- 特点：流式识别，向级联对话提供中间文本与最终转写。
- 适合评估：实时交互、级联组合。
- 实时性：项目已接入 WebSocket 流式识别及中间文本
- 部署：云端服务，需百炼配置
- 方言：具体模型支持的方言清单待核验
- 限制：网络、端点检测与噪声都会影响对话延迟。
- 证据：已核对当前项目适配器；本机性能未实测

### 有道 Confucius4-R2T2

- 类别：语音识别；项目已有适配。
- 特点：真流式 ASR。人还在说话时持续出字，已经提交的文字只增不改，适合交给后面的 Agent / 工具，而不是只给人看字幕。
- 适合评估：实时交互、级联组合、本地 / 国内可部署 sidecar。
- 实时性：项目已接入 WebSocket 真流式识别：160ms 出字，onPartial 只推已提交前缀，不把可变后缀交给 Agent
- 部署：本机 NVIDIA / vLLM sidecar，或国内可部署的有道服务；权重走 ModelScope / Hugging Face。Mac 不能跑该模型，Gateway 只连 WebSocket
- 方言：官方优化中英，并保留法德意日韩葡俄西阿等跨语种流式能力；不是方言专用模型
- 限制：不替换默认 DashScope STT。自部署绑 CUDA + vLLM；语言不要默认 zhen，否则可能整句才出字。代码 Apache-2.0，权重走网易模型许可，商用须单独看。热词 / 上下文 prompt 给 Agent 路由有用，跟读校对路径不要塞原文。
- 许可：代码 Apache-2.0；权重 NetEase Model Use License。
- 证据：官方 GitHub / Hugging Face / ModelScope 已核对 · 2026-09-21；本机未实测识别质量
- 来源：[资料页面](https://github.com/netease-youdao/Confucius4-R2T2)

### faster-whisper

- 类别：语音识别；项目已有适配。
- 特点：通过本地 HTTP 服务识别，具体 Whisper 模型由服务配置。
- 适合评估：本地部署、级联组合。
- 实时性：当前适配：缓存音频，句末发送 WAV，一次返回文本
- 部署：已接入本地 HTTP 接口；模型服务未检测
- 方言：需按具体语言与口音验证
- 限制：回调名 onPartial 不代表真正增量识别；不宜直接承诺低延迟。
- 证据：已核对当前项目适配器；本机性能未实测
- 来源：[资料页面](https://github.com/SYSTRAN/faster-whisper)

### FireRedASR

- 类别：语音识别；项目已有适配。
- 特点：面向中文、方言和英文识别，已接入本地服务适配器。
- 适合评估：本地部署、级联组合、方言识别。
- 实时性：当前适配：缓存音频，句末发送 WAV，一次返回文本
- 部署：已接入本地 HTTP 接口；模型服务未检测
- 方言：官方 ASR2 支持 20+ 中文方言 / 口音，包括粤语、四川话等
- 限制：当前选 AED；官方说明单段最多 60 秒，长录音须切分；流式 VAD 不等于流式 ASR。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/FireRedTeam/FireRedASR2S)

### Hojo-ASR-Multi-V1

- 类别：语音识别；项目已有适配。
- 特点：多语言识别；此前调研重点关注方言、噪声与中英混说场景。
- 适合评估：本地部署、级联组合、方言识别。
- 实时性：当前适配：缓存音频，句末发送 WAV，一次返回文本
- 部署：已接入本地 HTTP 接口；模型服务未检测
- 方言：官方 V1 文档列普通话、英语、粤语、四川话；Multi-V1 具体差异仍待核验
- 限制：适合噪声、口语修正、中英混说的对照评估；不能套用离线 WER 推断实时延迟。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/HojoAI/Hojo-ASR)

### Qwen3-ASR

- 类别：语音识别；候选，尚未接入。
- 特点：官方支持多语言、中文方言与流式 / 离线推理；尚未注册客户端适配器。
- 适合评估：本地部署、级联组合、实时交互、方言识别。
- 实时性：官方支持流式 / 离线；所读指南的流式路径依赖 vLLM，客户端未接入
- 部署：0.6B / 1.7B 模型；需准备推理环境
- 方言：官方列 30 种语言、22 种中文方言 / 口音，包括粤语、四川话、吴语和闽南语
- 限制：流式路径不支持批推理与时间戳；Apple Silicon 的实际后端需单独验证。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/QwenLM/Qwen3-ASR)

型号 / 部署变体：

- 0.6B：[Qwen/Qwen3-ASR-0.6B](https://huggingface.co/Qwen/Qwen3-ASR-0.6B)
- 1.7B：[Qwen/Qwen3-ASR-1.7B](https://huggingface.co/Qwen/Qwen3-ASR-1.7B)

### Qwen3.5 Omni Flash Realtime

- 类别：音频对话；项目已有适配。
- 特点：音频与文本实时交互，支持工具调用；客户端暂未开放图像输入。
- 适合评估：实时交互。
- 实时性：项目已有原生实时音频对话通道；全双工尚未实测
- 部署：云端百炼实时服务
- 方言：方言覆盖需按具体型号验证
- 限制：音频进出与工具调用已登记；不应当作可独立替换的 ASR 或 TTS 部件。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen3.5 Omni Plus Realtime

- 类别：音频对话；项目已有适配。
- 特点：音频与文本实时交互，支持工具调用；客户端暂未开放图像输入。
- 适合评估：实时交互。
- 实时性：项目已有原生实时音频对话通道；全双工尚未实测
- 部署：云端百炼实时服务
- 方言：方言覆盖需按具体型号验证
- 限制：音频进出与工具调用已登记；不应当作可独立替换的 ASR 或 TTS 部件。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen Audio 3.0 Realtime Plus

- 类别：音频对话；项目已有适配。
- 特点：实时音频对话与工具调用，采用智能轮次检测。
- 适合评估：实时交互。
- 实时性：项目已有原生实时音频对话通道；全双工尚未实测
- 部署：云端百炼实时服务
- 方言：方言覆盖需按具体型号验证
- 限制：音频进出与工具调用已登记；不应当作可独立替换的 ASR 或 TTS 部件。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen Audio 3.0 Realtime Flash

- 类别：音频对话；项目已有适配。
- 特点：实时音频对话与工具调用，采用智能轮次检测。
- 适合评估：实时交互。
- 实时性：项目已有原生实时音频对话通道；全双工尚未实测
- 部署：云端百炼实时服务
- 方言：方言覆盖需按具体型号验证
- 限制：音频进出与工具调用已登记；不应当作可独立替换的 ASR 或 TTS 部件。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen Audio 3.1 Live

- 类别：DashScope 下的云端实时语音全双工模型；项目沿用上游独立协议 adapter 和原生 Client 任务委派。
- 特点：百炼产品 ID 为 `qwen-audio-3.1-live`；双工 session 使用 `qwen-audio-4.0-realtime-preview`。
- 适合评估：实时语音对话及项目工具调用。
- 部署：DashScope Provider 下选择该模型；使用百炼业务空间专属 WebSocket 地址及 API Key。
- 计费：北京 ¥0.003330/秒，最低 3 秒，静音时长计费。
- 限制：使用不同于 DashScope Realtime 的 Live WebSocket 地址；需要业务空间专属 URL。真实账号已验证 4.0 Preview 前台收发音频、3.1 Realtime Flash 文字请求和 Responses 后台文本生成；前台工具派发仍需真实 Client 任务事件复测。
- 证据：[官方文档](https://help.aliyun.com/zh/model-studio/qwen-audio-live)；真实 API 复测与覆盖范围见[接入测试报告](../research/qwen-audio-provider-test-report-2026-12-07.zh.md)。

### Qwen Audio TTS

- 类别：语音合成；项目已有适配。
- 特点：提供 Flash / Plus 模型配置，支持音色与指令参数。
- 适合评估：实时交互、级联组合。
- 实时性：项目级联适配使用 WebSocket 接收音频块
- 部署：云端 Qwen Audio TTS；与开源 Qwen3-TTS 是不同接入路线
- 方言：要按具体模型与 voice ID 验证
- 限制：工作室一次生成与级联流式播放是不同使用入口。
- 证据：已核对当前项目适配器；本机性能未实测

### 系统中文音色

- 类别：语音合成；项目已有适配。
- 特点：使用 macOS 已安装音色，在本机生成音频，无需密钥。
- 适合评估：本地部署、级联组合、轻量端侧。
- 实时性：当前适配：收齐文本并获取完整音频后播放
- 部署：使用本机已安装的 macOS 中文音色，无额外权重与密钥
- 方言：取决于系统安装音色，不承诺任意方言
- 限制：适合基础朗读与链路验证，不具备声音克隆能力。
- 证据：已核对当前项目适配器；本机性能未实测

### FireRedTTS2

- 类别：语音合成；项目已有适配。
- 特点：通过本地语音服务合成，可作为级联对话的发声引擎。
- 适合评估：本地部署、级联组合、实时交互、长音频 / 多人。
- 实时性：当前适配：收齐文本并获取完整音频后播放
- 部署：本地模型服务需独立准备
- 方言：具体方言支持待核验
- 限制：官方支持流式多人生成；本项目仍为 stream:false，尚未利用该能力。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/FireRedTeam/FireRedTTS2)

### Breeze-TTS-2

- 类别：语音合成；项目已有适配。
- 特点：克隆、设计和指令控制候选；当前客户端按整段音频返回。
- 适合评估：本地部署、级联组合、实时交互。
- 实时性：当前适配：收齐文本并获取完整音频后播放
- 部署：官方：普通推理约 7.7GiB，建议 12GB GPU；快路径约 14.4GiB，建议 24GB GPU
- 方言：官方描述中文、英文克隆 / 设计 / 指导；具体方言仍需验证
- 限制：官方 H100 预热快路径 TTFA <40ms、RTF 0.32；本适配仍 stream:false。代码 Apache 2.0；权重、衍生物、自托管输出限研究及非商业。
- 证据：官方 ModelScope 模型卡与项目适配器已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://modelscope.ai/models/BreezeBlue/Breeze-TTS-2)

### Fish Audio Drama 3

- 类别：语音合成；项目已有适配。
- 特点：支持参考音色 ID 与延迟偏好配置。默认模型 `drama-3`。
- 适合评估：实时交互、级联组合。
- 实时性：项目已读取 HTTP PCM 流；按句提交合成
- 部署：当前默认云端 drama-3，需密钥与参考音色 ID。仍可选 `s2.1-pro`、`s2.1-pro-free`、`s2-pro`、`s1`
- 方言：具体方言与音色待核验
- 限制：不能用云端可用状态代表本地 Fish Speech 已安装。drama-3 的行为与可用性可能变化。
- 证据：Fish Audio OpenAPI Text to Speech 已核对 · 2026-09-24；本机性能未实测
- 来源：[资料页面](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech)

### Drama 3 · ComfyUI 本地生成（独立支线）

- 类别：TTS / 参考音色克隆 / 多人对白；独立于 K 歌 ASR 与语音增强。
- 适合评估：数字人配音、视频对白、多角色语音生成；ComfyUI 节点还带 Qwen3-ASR，用于转写克隆参考音频，不应把它当成嘈杂 K 歌 ASR 的优化结果。
- 8GB 显存口径：项目 README 的最低配置是 NVIDIA GPU 8GB VRAM，并将专家权重放系统内存；系统 RAM 建议约 32GB（W4A8）或 48GB（FP8）。模型不是完整驻留在 8GB 显存中。
- 实测口径：README 列出的实体测试 GPU 是 RTX 3090 / 4090；12GB 与 8GB 是在 RTX 3090 上限制可用显存模拟。X 帖所说的 16GB RTX 4080 是发帖者报告，项目 README 测试矩阵未列出，需视为社区实测而非仓库复现。
- 速度：仓库报告的 8GB 限额 RTX 3090 情况下，INT8 专家 9 秒语音约 9.9 秒生成；FP8 约 20.7 秒。结果依赖量化、CPU、系统内存与 CUDA kernel，不代表所有 8GB 卡。
- 硬件边界：该 ComfyUI 路线依赖 NVIDIA CUDA，不适用于 Apple Silicon Mac 本地运行。Mac 上如要测试 Drama 3，应另查 MLX 可用实现，不能沿用此 8GB CUDA 结论。
- 许可边界：仓库代码以 GPL-3.0 为主，部分代码为 Apache-2.0 / Fish Audio 授权；Drama 3 权重与输出遵循 Fish Audio Community License，商用及托管服务须按其条款核验。
- 证据：上游项目说明已核对 · 2026-11-03；当前项目未接入此 ComfyUI 支线，也未在本机复现
- 来源：[ComfyUI-Drama3 项目与硬件说明](https://github.com/PedroMarinhoDev/ComfyUI-Drama3) · [项目模型文件](https://huggingface.co/PedroMarinhoDev/Drama-3-ComfyUI)
- 流程图：[Drama 3 语音生成支线](../karaoke-voice-generation-sidecar.svg)

### MiniMax Speech

- 类别：语音合成；项目已有适配。
- 特点：使用云端模型与音色 ID 生成语音。
- 适合评估：实时交互、级联组合、长音频 / 多人。
- 实时性：项目已接入 SSE 音频块；当前默认 speech-02-turbo
- 部署：云端 API，需密钥及 voice ID
- 方言：当前 language_boost 为 Chinese；不代表已验证所有方言
- 限制：声音质量、长文稳定性与新版本效果需要按型号试听对比。
- 证据：已核对当前项目适配器；本机性能未实测
- 来源：[资料页面](https://minimax.io/audio)

### ListenHub FlowTTS

- 类别：语音合成；项目已有适配。
- 特点：使用云端说话人 ID，可接入级联语音链路。
- 适合评估：级联组合。
- 实时性：项目先下载完整 MP3 再转 PCM；不是生成过程中的流式输出
- 部署：云端服务并依赖本地 FFmpeg
- 方言：具体方言音色待核验
- 限制：分块播放完整文件不等于流式合成。
- 证据：已核对当前项目适配器；本机性能未实测

### Voicebox 语音服务

- 类别：语音合成；项目已有适配。
- 特点：连接本地语音服务；具体模型由该服务管理。
- 适合评估：本地部署、级联组合。
- 实时性：当前适配：收齐文本并获取完整音频后播放
- 部署：本地模型服务需独立准备
- 方言：具体方言音色待核验
- 限制：Voicebox 是服务层，需确认它实际加载的模型；不是固定一款系统音色。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen Flash（项目级联默认）

- 类别：语言模型；项目已有适配。
- 特点：现有级联链路的默认文本推理模型，负责生成回复和工具调用。
- 适合评估：级联组合、实时交互。
- 实时性：项目已接入流式文本与工具调用；实际延迟需测量
- 部署：默认使用云端兼容接口，可通过配置更换模型与端点
- 方言：处理识别后的文本，不直接承担方言识别或合成
- 限制：同一链路可以更换推理模型；不要把它与 Qwen 原生语音端到端模型混为一谈。
- 证据：已核对当前项目适配器；本机性能未实测

### Qwen3-TTS

- 类别：语音合成；候选，尚未接入。
- 特点：开源音色克隆、音色设计与预设音色家族；不同子型号不能互换能力。
- 适合评估：本地部署、级联组合、实时交互、方言合成。
- 实时性：模型支持流式；本客户端尚未接入，所读 vLLM-Omni 指南仍注明离线推理
- 部署：需模型、Tokenizer 与推理服务；不能直接套用云端 Qwen TTS 配置
- 方言：CustomVoice 中 Dylan 为北京话音色、Eric 为四川话音色；不表示任意方言都支持
- 限制：Base 用于克隆、VoiceDesign 用于设计；须选择正确子型号并验证流式后端。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/QwenLM/Qwen3-TTS)

型号 / 部署变体：

- CustomVoice 1.7B：[Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)
- CustomVoice 0.6B：[Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice)
- Base 1.7B：[Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)
- VoiceDesign 1.7B：[Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign)

### 小米 MiMo-Audio-7B-Instruct

- 类别：音频对话；候选，尚未接入。
- 特点：音频理解、口语对话和指令式 TTS 候选；Base 版另侧重少样本音频任务。
- 适合评估：本地部署。
- 实时性：能做语音对话；尚无本客户端流式及全双工验证
- 部署：官方示例：Linux、Python 3.12、CUDA ≥ 12，另需 1.2B 音频 Tokenizer
- 方言：本次资料未确立具体方言清单
- 限制：7B 模型与音频 Tokenizer 要分别计入资源；不是 Mac 开箱即用方案。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/XiaomiMiMo/MiMo-Audio)

### MiniMax-M2.5

- 类别：语言模型；候选，尚未接入。
- 特点：编码、搜索和工具调用导向的语言模型，用于复杂代理任务选型。
- 适合评估：级联组合。
- 实时性：复杂任务能力不等于低首字延迟；对话需控制推理预算
- 部署：官方提供 API 与权重渠道；自托管资源需单独评估
- 方言：语言模型，不负责识别或合成方言
- 限制：优先作为复杂任务后台模型评估；不要作为轻量端侧模型默认安装。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/MiniMax-AI/MiniMax-M2.5)

### 字节 Seed-OSS-36B-Instruct

- 类别：语言模型；候选，尚未接入。
- 特点：开放权重的长上下文、推理和代理模型；与豆包云端语音服务分开评估。
- 适合评估：级联组合、本地部署。
- 实时性：支持思考预算控制；本机首字延迟未测
- 部署：36B 参数，自托管需评估内存与推理服务
- 方言：语言模型，不替代 ASR / TTS
- 限制：官方主要优化国际化场景，不能凭品牌推断中文语音效果。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/ByteDance-Seed/seed-oss)

### 豆包语音识别（待选具体型号）

- 类别：语音识别；候选，尚未接入。
- 特点：纳入中文、方言及流式识别对照评测；当前不宣称已验证支持。
- 适合评估：级联组合。
- 实时性：具体型号及流式接口待核验
- 部署：云端服务候选，需用户开通
- 方言：具体方言及音色待核验
- 限制：未接入，不能以厂商品牌代替模型能力。
- 证据：用户提供的清单；官方模型卡待核验
- 来源：[资料页面](https://www.volcengine.com/)

### 豆包语音合成（待选具体型号）

- 类别：语音合成；候选，尚未接入。
- 特点：纳入中文配音、声音克隆与实时合成选型；音色、接口版本需要逐项核验。
- 适合评估：级联组合。
- 实时性：具体型号及流式接口待核验
- 部署：云端服务候选，需用户开通
- 方言：具体方言及音色待核验
- 限制：未接入，不能以厂商品牌代替模型能力。
- 证据：用户提供的清单；官方模型卡待核验
- 来源：[资料页面](https://www.volcengine.com/)

### 豆包实时语音（待选具体型号）

- 类别：音频对话；候选，尚未接入。
- 特点：端到端语音对话的待评估服务，不能用豆包 ASR 或 TTS 的能力代替。
- 适合评估：实时交互。
- 实时性：具体型号及流式接口待核验
- 部署：云端服务候选，需用户开通
- 方言：具体方言及音色待核验
- 限制：未接入，不能以厂商品牌代替模型能力。
- 证据：用户提供的清单；官方模型卡待核验
- 来源：[资料页面](https://www.volcengine.com/)

### Eleven Flash v2.5

- 类别：语音合成；候选，尚未接入。
- 特点：偏低延迟对话合成
- 适合评估：级联组合、实时交互。
- 实时性：官方定位低延迟；标称约 75ms 不包含本客户端网络与播放链路
- 部署：云端服务，客户端未接入
- 方言：官方描述多语言；具体中文方言需逐音色验证
- 限制：自然度、情绪和一致性需要同文稿盲听；不能跨模型套用延迟或音色能力。
- 证据：官方首页已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://elevenlabs.io/)

### Eleven Multilingual v2

- 类别：语音合成；候选，尚未接入。
- 特点：偏稳定旁白与长文本制作
- 适合评估：级联组合、长音频 / 多人。
- 实时性：具体模型流式接口与延迟需进一步验证
- 部署：云端服务，客户端未接入
- 方言：官方描述多语言；具体中文方言需逐音色验证
- 限制：自然度、情绪和一致性需要同文稿盲听；不能跨模型套用延迟或音色能力。
- 证据：官方首页已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://elevenlabs.io/)

### Eleven v3

- 类别：语音合成；候选，尚未接入。
- 特点：偏情绪表现与可控表达
- 适合评估：级联组合、长音频 / 多人。
- 实时性：具体模型流式接口与延迟需进一步验证
- 部署：云端服务，客户端未接入
- 方言：官方描述多语言；具体中文方言需逐音色验证
- 限制：自然度、情绪和一致性需要同文稿盲听；不能跨模型套用延迟或音色能力。
- 证据：官方首页已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://elevenlabs.io/)

### Qwen Audiobook Converter

- 类别：制作流程；候选，尚未接入。
- 特点：把文档分块送入本地 Qwen3-TTS，再组装为有声书；是制作工具，不是新模型。
- 适合评估：本地部署、长音频 / 多人、整书制作。
- 实时性：离线批量制作，不用于实时对话
- 部署：Python、FFmpeg 与运行中的 Qwen3-TTS Gradio 服务；当前客户端未整合
- 方言：沿用底层 TTS；上游代码默认 English / Ryan，不能直接用于中文整书
- 限制：已有分块缓存、重试和 MP3 拼接；章节识别、持久化续跑、M4B 仍在路线图。缓存键缺少语言、模型版本和参考音频内容指纹。
- 证据：上游 README 与转换器代码已核对 · 2026-09-07
- 来源：[资料页面](https://github.com/WhiskeyCoder/Qwen3-Audiobook-Converter)

### Fish Speech / S2 Pro

- 类别：语音合成；候选，尚未接入。
- 特点：参考音频克隆、情绪标签及多人生成；与已接入的 Fish 云端 Drama 3 分开。
- 适合评估：本地部署、级联组合、实时交互、长音频 / 多人。
- 实时性：官方提供 SGLang 流式路径；本地适配尚未接入
- 部署：需自托管推理服务；官方延迟示例使用 H200，不是本机 Mac 数据
- 方言：多语言支持不等于已验证特定中文方言
- 限制：当前仓库与权重采用 FISH AUDIO RESEARCH LICENSE；使用条件需单独核对。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/fishaudio/fish-speech)

### VibeVoice-TTS-1.5B

- 类别：语音合成；候选，尚未接入。
- 特点：长音频、多说话人研究路线；官方描述最长 90 分钟、最多 4 位说话人。
- 适合评估：长音频 / 多人。
- 实时性：长文本生产路线，不等于实时对话或全双工
- 部署：原 TTS 代码已从官方仓库移除；下载权重不代表有完整可用部署链
- 方言：官方列中文等语言，具体方言未核验
- 限制：仅作为研究参考，不能呈现为可一键安装的本地方案。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/microsoft/VibeVoice)

### VibeVoice-Realtime-0.5B

- 类别：语音合成；候选，尚未接入。
- 特点：支持流式文本输入的轻量 TTS，与 90 分钟多人版本是不同模型。
- 适合评估：本地部署、级联组合、实时交互、轻量端侧。
- 实时性：官方提供流式文本合成路径；本客户端未接入
- 部署：需单独准备 0.5B 模型与推理环境
- 方言：中文与方言音色需要单独验证，不能继承长音频版本的语言结论
- 限制：官方约 300ms 的演示值不是本机实测；也不表示可同时听说。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/microsoft/VibeVoice)

### VibeVoice-ASR-7B

- 类别：语音识别；候选，尚未接入。
- 特点：长录音结构化转写：谁、何时、说了什么；支持热词。
- 适合评估：本地部署、长音频 / 多人。
- 实时性：长录音单次处理路线；实时转写应选独立 Streaming 版本
- 部署：需要 7B ASR 模型与推理环境
- 方言：多语言能力已描述，中文具体方言需验证
- 限制：更适合会议转写评估，不能把最长 60 分钟输入当作低延迟指标。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/microsoft/VibeVoice)

### VibeVoice-ASR-Streaming-7B

- 类别：语音识别；候选，尚未接入。
- 特点：官方 2026-09-03 发布的流式识别版本，持续输出说话人及文本。
- 适合评估：本地部署、级联组合、实时交互、长音频 / 多人。
- 实时性：按音频块输出文本；客户端尚未接入
- 部署：需独立 Streaming 模型和推理服务
- 方言：官方描述 10 种语言，具体方言待核验
- 限制：与非流式 ASR、BitNet CPU 版本分开验证，不能套用其内存和速度数据。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/microsoft/VibeVoice)

### VibeVoice-ASR-BitNet

- 类别：语音识别；候选，尚未接入。
- 特点：CPU 量化推理路线，可作为不依赖 GPU 的识别候选。
- 适合评估：本地部署、级联组合、轻量端侧。
- 实时性：官方报告 RTF < 1；这不等同于流式增量输出
- 部署：官方提供 VibeASR.cpp；目标 Mac 性能仍需测量
- 方言：具体中文方言能力待核验
- 限制：模型体积不等于运行内存；CPU 线程数、音频长度与精度须同时记录。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测
- 来源：[资料页面](https://github.com/microsoft/VibeVoice)

### VoiceMem

- 类别：记忆系统；项目已有适配。
- 特点：语音智能体的事实、情绪与关系记忆系统；已有本项目的当前轮次检索桥。
- 适合评估：级联组合、长期记忆、本地部署。
- 实时性：可利用 ASR 中间结果提前检索；句末 ASR 无法提供同样的提前量
- 部署：本地 Python 桥与 E5；抽取或回复模型是否云端由配置决定
- 方言：依赖上游 ASR，不是新的方言识别模型
- 限制：现有桥只检索，不调用 ingest；持久化仍由本项目记忆层负责，避免重复写入。
- 证据：官方 README 已核对 · 2026-09-07；本机未实测；项目桥接代码已核对
- 来源：[资料页面](https://github.com/xzf-thu/Voicemem)

### Audio8-ASR-0.1B

- 类别：语音识别；候选，尚未接入。
- 特点：Audio8 发布清单中的 0.1B 规模识别候选；部署变体合并展示。
- 适合评估：本地部署、级联组合、轻量端侧、方言识别。
- 实时性：iOS 示例为录音后单次转写；尚未确立真正增量 ASR
- 部署：iOS：音频编码器走 Core ML / ANE，INT4 解码器走 CPU ONNX；普通 ONNX 是另一部署路径
- 方言：模型卡列中文、英语、粤语等语言
- 限制：约 200MB 是官方 iPhone 示例口径；ONNX 峰值约 1.1GB，不能互换，也不代表 Mac 实测。
- 参数口径：官方列解码器 103,502,336 参数，端到端 323,990,528 参数。
- 许可：基础模型、iOS ANE、ONNX 卡片均标注 CC-BY-NC-4.0。
- 证据：官方 Hugging Face 三张模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/Audio8-ASR-0.1B)

型号 / 部署变体：

- 原版：[Audio8/Audio8-ASR-0.1B](https://huggingface.co/Audio8/Audio8-ASR-0.1B)
- iOS ANE：[Audio8/Audio8-ASR-0.1B-iOS-ANE](https://huggingface.co/Audio8/Audio8-ASR-0.1B-iOS-ANE)
- ONNX Runtime：[Audio8/Audio8-ASR-0.1B-onnx-runtime](https://huggingface.co/Audio8/Audio8-ASR-0.1B-onnx-runtime)

### ARK-ASR-0.6B

- 类别：语音识别；候选，尚未接入。
- 特点：Audio8 发布清单中的 0.6B 规模识别候选；部署变体合并展示。
- 适合评估：本地部署、级联组合、轻量端侧。
- 实时性：尚未核验流式输入、增量输出与延迟
- 部署：按变体验证运行后端；不代表已适配当前 Mac
- 方言：官方列中文、英语等 19 种语言；未确立具体中文方言
- 限制：INT8 / INT4 是量化精度，ANE / ONNX 是部署路径；分组关系来自用户清单，兼容性未确认。
- 参数口径：0.6B 指解码器；还包括独立约 0.6B 音频编码器和适配层。
- 许可：原版与 INT8 ONNX 卡片标注 Apache-2.0。
- 证据：官方原版及 INT8 模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/ARK-ASR-0.6B)

型号 / 部署变体：

- 原版：[Audio8/ARK-ASR-0.6B](https://huggingface.co/Audio8/ARK-ASR-0.6B)
- INT8 ONNX：[Audio8/ark-asr-0.6b-int8-onnx](https://huggingface.co/Audio8/ark-asr-0.6b-int8-onnx)

### ARK-ASR-3B

- 类别：语音识别；候选，尚未接入。
- 特点：Audio8 发布清单中的 3B 规模识别候选；部署变体合并展示。
- 适合评估：本地部署、级联组合。
- 实时性：尚未核验流式输入、增量输出与延迟
- 部署：按变体验证运行后端；不代表已适配当前 Mac
- 方言：官方列中文、英语等 19 种语言；具体中文方言未确立
- 限制：INT8 / INT4 是量化精度，ANE / ONNX 是部署路径；分组关系来自用户清单，兼容性未确认。
- 参数口径：官方描述 3B 级解码器，另有 Whisper 风格音频编码器和适配层。
- 许可：当前模型卡标注 Apache-2.0。
- 证据：官方模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/ARK-ASR-3B)

型号 / 部署变体：

- 原版：[Audio8/ARK-ASR-3B](https://huggingface.co/Audio8/ARK-ASR-3B)

### Audio8-TTS-0.1B

- 类别：语音合成；候选，尚未接入。
- 特点：Audio8 发布清单中的 0.1B 规模合成候选；部署变体合并展示。
- 适合评估：本地部署、级联组合、轻量端侧、实时交互、方言合成。
- 实时性：官方提供流式 PCM 服务路径；客户端未接入
- 部署：Preview 原生推理与 ONNX INT8 运行时需分别准备；Codec 和音色注册还占资源
- 方言：ONNX INT8 卡片列粤语等 11 种语言；Preview 的语言清单不同，不能继承变体能力
- 限制：此卡按发布规模合并展示，两个检查点的参数、语言与许可不相同。
- 参数口径：Preview 主模型约 170M、Codec 解码器另约 120M；ONNX INT8 卡片称主模型约 100M，不宜当成同一检查点。
- 许可：Preview：Audio8 Community License v1.0；ONNX INT8：模型卡标注 Apache-2.0，需按下载版本核对。
- 证据：官方 Preview 与 ONNX INT8 模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/Audio8-TTS-Preview-0.1b)

型号 / 部署变体：

- Preview：[Audio8/Audio8-TTS-Preview-0.1b](https://huggingface.co/Audio8/Audio8-TTS-Preview-0.1b)
- ONNX INT8：[Audio8/audio8-TTS-0.1B-ONNX-INT8](https://huggingface.co/Audio8/audio8-TTS-0.1B-ONNX-INT8)

### GPA · 统一音频模型

- 类别：统一音频；候选，尚未接入。
- 特点：General Purpose Audio：统一 ASR、TTS 与声音转换，不仅是 TTS。
- 适合评估：本地部署、级联组合、轻量端侧、实时交互。
- 实时性：官方提供 ASR / TTS 流式及并发评测；客户端尚未接入
- 部署：需模型与对应服务；独立 GPA-TTS 蒸馏运行时另行选择
- 方言：模型卡列中文、英语；具体方言待测
- 限制：官方表中 RTF 文字定义与数值口径需进一步核对，暂不作跨模型速度排名。
- 许可：模型卡标注 Apache-2.0。
- 证据：官方模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/GPA)

型号 / 部署变体：

- GPA：[Audio8/GPA](https://huggingface.co/Audio8/GPA)

### Audio8-TTS-Preview-0.6B

- 类别：语音合成；候选，尚未接入。
- 特点：Audio8 发布清单中的 0.6B 规模合成候选；部署变体合并展示。
- 适合评估：本地部署、级联组合、轻量端侧、实时交互、方言合成。
- 实时性：官方提供流式 PCM 与兼容 API 服务路径；客户端未接入
- 部署：ONNX INT4 官方 Apple M2 示例加载约 1GiB、完整流程峰值约 1.55GiB，非本机实测
- 方言：INT4 卡片列中文、粤语等 11 种语言；其他变体需分别验证
- 限制：INT8 / INT4 是量化精度，ANE / ONNX 是部署路径；分组关系来自用户清单，兼容性未确认。
- 参数口径：ONNX INT4 卡片列主模型 601,159,424 参数，不含 Codec。
- 许可：本次核验的 Preview 0.6B 与 ONNX INT4 卡片均标注 Apache-2.0。
- 证据：官方 Preview 与 ONNX INT4 模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/Audio8-TTS-Preview-0.6b)

型号 / 部署变体：

- Preview：[Audio8/Audio8-TTS-Preview-0.6b](https://huggingface.co/Audio8/Audio8-TTS-Preview-0.6b)
- ONNX INT4：[Audio8/Audio8-TTS-Preview-0.6B-ONNX-INT4](https://huggingface.co/Audio8/Audio8-TTS-Preview-0.6B-ONNX-INT4)

### GPA-v1.5 · 统一音频模型

- 类别：统一音频；候选，尚未接入。
- 特点：原生 v1.5 路径已列 ASR 与带参考声音的 TTS；声音转换仍在该路径路线图中。
- 适合评估：本地部署、级联组合。
- 实时性：官方提供 ONNX CLI / FastAPI 路径；具体增量协议待验证
- 部署：原生 HF 权重与 ONNX 资产分仓；需配套音频 Tokenizer
- 方言：模型卡列中文、英语，具体方言待测
- 限制：不能仅根据标题认定原生声音转换已完成；也不能继承 GPA 0.3B 的全部部署结论。
- 参数口径：用户清单称 1B；当前模型卡评测表列 0.6B，不能据此认定端到端总参数。
- 许可：当前模型卡标注 Apache-2.0。
- 证据：官方模型卡已核对 · 2026-09-08；本机未实测
- 来源：[资料页面](https://huggingface.co/Audio8/GPA-v1.5)

型号 / 部署变体：

- GPA-v1.5：[Audio8/GPA-v1.5](https://huggingface.co/Audio8/GPA-v1.5)

### 阿里语音前端七件套（降噪 / 回声 / 分离）

线索来自 [AIGCLINK 推文](https://x.com/aigclink/status/2097869858570719468)；以下以 ModelScope 模型卡为准。七个模型都是**候选前端**，当前聆界未接入；macOS 对话默认仍用 CoreAudio AEC。

推荐组合（推文口径，接入前仍须实测）：

- 语音助手 / ASR：降噪组合（ZipEnhancer / FRCRN / DFSMN ANS）
- 实时通话 / 会议：JAEC + 降噪
- 多人会议 / 访谈：分离（FLASepformer / MossFormer2）+ VAD / ASR

合集：[FLASepformer-JAEC](https://www.modelscope.cn/collections/iic/FLASepformer-JAEC)

### JAEC 16k · 可解释回声消除

- 类别：回声消除；候选，尚未接入。
- 特点：16 kHz 实时通信 AEC 前端；神经网络时延估计（TDE）+ 自适应线性处理（LP）；算法延迟固定 352 采样点（22 ms）；每帧 160 采样点（10 ms）。
- 适合评估：实时通话、扬声器外放对话、级联组合。
- 实时性：官方表列 macOS Arm64 / Apple M4 中位 RTF 约 0.0020（仅 Python 逐帧推理，不含 I/O 与初始化）
- 部署：需 ModelScope > 1.39.1（或 master 源码）；原生库 macOS Arm64、Linux x86-64、Windows x86-64；`trust_native_code=True`
- 方言：信号处理前端，不负责识别 / 合成
- 限制：必须提供等长的 `nearend_mic` 与 `farend_speech`；仅线性回声，不含 NLP / 非线性失真；不支持 Linux Arm64、Android、iOS。不能替代 macOS CoreAudio AEC，除非单独做能力协商与对照。
- 许可：Apache License 2.0。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_jaec_aec_16k)

### FLASepformer · 高效语音分离

- 类别：语音分离；候选，尚未接入。
- 特点：Focused Linear Attention 将长序列注意力从二次改为线性；发布变体含 FLA-SepReformer-B 与 FLA-TFLocoformer-M；8 kHz 单声道双说话人分离。
- 适合评估：多人会议、访谈、播客抢话前处理；ASR / diarization 前端。
- 实时性：论文口径 30s 混合相对 SepReformer 约 1.5–2.3× 加速、显存约 16%–32%；当前 pipeline 整段加载，不是流式
- 部署：ModelScope pipeline + PyTorch；可选 ONNX 导出；`damo/` 与 `iic/` 为同族别名
- 方言：干净 Libri2Mix 训练；噪声、混响、音乐、电话信道会降质
- 限制：固定两路输出、说话人顺序不固定；过强分离不能当通用降噪。权重 CC BY-NC 4.0，仅非商业研究。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[合集](https://www.modelscope.cn/collections/iic/FLASepformer-JAEC)；论文 [Interspeech 2025](https://www.isca-archive.org/interspeech_2025/wang25j_interspeech.html)

型号 / 部署变体：

- FLA-SepReformer-B / Libri2Mix-100：[iic/speech_flatsepreformer_separation_temporal_8k_base_libri2mix100](https://www.modelscope.cn/models/iic/speech_flatsepreformer_separation_temporal_8k_base_libri2mix100)
- FLA-TFLocoformer-M / Libri2Mix-360：[iic/speech_flatflocoformer_separation_timefrequency_8k_middle_libri2mix360](https://www.modelscope.cn/models/iic/speech_flatflocoformer_separation_timefrequency_8k_middle_libri2mix360)

### ZipEnhancer 16k · 单麦降噪

- 类别：语音降噪；候选，尚未接入。
- 特点：单通道 16 kHz 智能降噪；Dual-Path Zipformer 结构。
- 适合评估：语音助手 / ASR 前处理、录音清理。
- 实时性：具体流式协议与本机 RTF 未核验
- 部署：ModelScope；`iic/speech_zipenhancer_ans_multiloss_16k_base`
- 限制：降噪不是 AEC，也不能拆开重叠人声。
- 许可：Apache License 2.0。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_zipenhancer_ans_multiloss_16k_base)

### NemotronLabs RE-USE · MLX 多语言语音增强

- 类别：通用语音增强；Apple Silicon 本地评估候选，尚未接入本项目。
- 特点：9.6M 参数；官方列出单声道 8–48 kHz 输入输出，面向噪声、混响、削波、带宽受限、编解码损伤、丢包和低质量麦克风。
- 适合评估：嘈杂 K 歌录音的 ASR 前处理；MLX-Audio 已列出该模型，可与原始录音配对跑 ASR。
- 多人语音：模型卡称重叠说话时倾向保留主说话人并压低其他人；这可能适合旁人噪声，也可能损伤伴唱/合唱，需加入目标歌手与背景人声对照。
- 限制：官方结果来自 URGENT 2025，不代表中文包房、音乐伴奏或目标歌声上的识别提升；本机速度、实时性和主观音质未测。先做离线同音频 AB，再决定是否进实时链。
- 许可：OpenMDW-1.1；使用前核对许可条款。
- 证据：NVIDIA 模型卡及 MLX-Audio 上游 README 已核对 · 2026-11-03；本机未实测
- 来源：[NVIDIA 模型卡](https://huggingface.co/nvidia/NVIDIA-NemotronLabs-RE-USE) · [MLX-Audio](https://github.com/Blaizzy/mlx-audio)

### DFSMN ANS 48k · 实时近场降噪

- 类别：语音降噪；候选，尚未接入。
- 特点：48 kHz 单通道近场实时降噪；pipeline 支持 PCM 流式。
- 适合评估：高采样率通话 / 录音前处理。
- 实时性：官方定位实时近场；本机延迟未测
- 部署：ModelScope；`iic/speech_dfsmn_ans_psm_48k_causal`
- 限制：48k 路径不能与 16k ASR / AEC 直接串而不做重采样核算。
- 许可：Apache License 2.0。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_dfsmn_ans_psm_48k_causal)

### FRCRN 16k · 复杂噪声增强

- 类别：语音降噪；候选，尚未接入。
- 特点：16 kHz 单通道降噪 / 增强；ClearerVoice 路线存量模型。
- 适合评估：噪声环境下的 ASR 前处理对照。
- 实时性：具体流式与延迟未在本项目核验
- 部署：ModelScope；`iic/speech_frcrn_ans_cirm_16k`
- 限制：与 ZipEnhancer 同属降噪族，按场景盲听选，不要叠多层默认全开。
- 许可：Apache License 2.0。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_frcrn_ans_cirm_16k)

### MossFormer2 8k · 语音分离（存量对照）

- 类别：语音分离；候选，尚未接入。
- 特点：8 kHz 单通道双说话人分离；ClearerVoice / ModelScope 存量对照基线。
- 适合评估：与 FLASepformer 的质量 / 延迟 / 显存对照。
- 实时性：整段分离路线；不代表流式
- 部署：ModelScope；`iic/speech_mossformer2_separation_temporal_8k`
- 限制：8k 双说话人；新评估优先对照 FLASepformer，不要重复接入两套默认分离器。
- 许可：Apache License 2.0。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_mossformer2_separation_temporal_8k)

### DFSMN AEC 16k · 回声消除（存量对照）

- 类别：回声消除；候选，尚未接入。
- 特点：16 kHz 单麦 + 单参考；线性滤波 + DFSMN 残余抑制。
- 适合评估：与 JAEC 的可解释性 / 延迟 / 残余回声对照。
- 实时性：通话场景定位；本机未测
- 部署：ModelScope；`iic/speech_dfsmn_aec_psm_16k`
- 限制：麦 / 参考延迟需在训练假设内（模型卡约 500ms）；有音乐时可能被抑制。新评估优先对照 JAEC。
- 证据：官方 ModelScope 模型卡已核对 · 2026-09-10；本机未实测
- 来源：[资料页面](https://www.modelscope.cn/models/iic/speech_dfsmn_aec_psm_16k)
