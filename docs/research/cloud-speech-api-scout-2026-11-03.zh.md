# 云端语音模型 API 走查清单（2026-11-03）

目的：为 VoiceAgent / K 歌嘈杂环境找当前能通过公开 API 或云端服务调用、值得拉到同一评测台的语音能力。本文基于厂商文档和 ModelScope 模型卡核对，不代表本仓已接入，也不代表我们已经做过效果实测。模型“较新”以本次官方模型目录/文档状态为准，不按社区帖子里的榜单结论排序。

## 先给结论

1. **K 歌 ASR 第一批：** 阿里百炼 `qwen-audio-3.1-asr-flash-streaming`、`fun-asr-realtime`（可固定 `2026-02-28` 快照）、`qwen3-asr-flash-realtime`；加火山引擎豆包 ASR 当前可申请版本作跨厂商基线。优先测原始嘈杂音频和 MLX-Audio RE-USE 处理后音频两种输入。
2. **上下文/结构化第一批：** 百炼 `qwen-audio-3.1-asr-flash-streaming`，官方明确有热词和提示上下文；录音文件走 `qwen-audio-3.1-asr-flash-filetrans`，可比较热词、上下文与说话人分离。实时方案里需要逐字时间戳时，优先比较 Qwen Audio ASR Streaming / Fun-ASR-Realtime；`qwen3-asr-flash-realtime` 当前文档标注不返回时间戳。
3. **TTS/克隆第一批：** 百炼 `cosyvoice-v3.5-plus/flash`、`qwen-audio-3.1-tts-flash`，火山 `seed-tts-2.0` + `seed-icl-2.0`，MiniMax `speech-2.8-hd`。它们分别覆盖情绪/方言控制、轻量克隆和流式、统一音色复刻/实时合成、拟真表达/声音标签。
4. **端到端实时语音：** 百炼模型目录出现 `qwen3.5-omni-plus`、`qwen3.8-omni-flash-realtime`、`qwen-audio-3.1-realtime-plus` 等可调用条目；可以作为语音 Agent 竞品测延迟、打断与工具调用，但不应替代 K 歌“歌词/歌名/歌手结构化识别”专项基准。
5. **ModelScope 的角色：** 适合发现和下载开放权重、在线体验与自部署基线。公开的 SenseVoice/FunASR 模型能力很丰富；“模型页有在线体验”或“仓库可部署”不等于 ModelScope 提供了稳定托管 API。API-Inference 的公开介绍主要讲 OpenAI 兼容 LLM 接口，语音模型需逐个确认模型页的 Inference API 状态，或用 FunASR 部署自己的服务。

## 候选矩阵

| 方向 | 候选 / 官方模型 ID | 能力特点 | 适合我们测什么 | 接入与边界 |
| --- | --- | --- | --- | --- |
| 实时 ASR | 阿里 `qwen-audio-3.1-asr-flash-streaming` | 流式；可传热词和 prompt 上下文；支持多种音频格式，实时文档支持字/词时间戳 | K 歌曲名、歌手名、数字/英文、部分歌词被伴奏盖住；热词召回与误触发 | 百炼 WebSocket；时间戳与最终文本修订需要一起记录 |
| 实时 ASR | 阿里 `fun-asr-realtime` / `fun-asr-realtime-2026-02-28` | 实时 ASR；有稳定 ID 与快照 ID；文档给出字/词级时间戳 | 作为传统流式基线，对比 Qwen ASR 在嘈杂、重叠和局部歌词场景的表现 | 百炼 WebSocket；确认账号区域、快照可用性及开通状态 |
| 实时 ASR | 阿里 `qwen3-asr-flash-realtime` | 轻量实时识别路线；文档列出实时支持，但目前不返回时间戳 | 比识别延迟、WER/CER、热词命中与指令槽位完整率 | 百炼 WebSocket；没有词级对齐时不能直接用作卡拉 OK 字幕对齐 |
| 文件 ASR / 语义 | 阿里 `qwen-audio-3.1-asr-flash-filetrans` | 官方推荐录音文件识别；支持热词、prompt 上下文、说话人分离 | 用同一段 K 歌录音做完整回合复核和多人插话分离 | 异步/文件接口；延迟不应与实时流式混为一项 |
| ASR / 声学事件 | ModelScope `iic/SenseVoiceSmall` + FunASR | ASR、语言识别、情绪、声学事件/音乐/笑声等富文本；支持本地运行与 FunASR server | 低成本本地基线；判断音乐/掌声等事件是否能辅助噪声分流 | 模型权重可下；FunASR server 自己部署。公开模型卡没有证明 ModelScope 托管 ASR API 可用 |
| TTS / 语音克隆 | 阿里 `cosyvoice-v3.5-plus` / `cosyvoice-v3.5-flash` | 实时/非实时；声音克隆、声音设计与自然语言风格控制；多方言能力 | 普通播报、情绪表达、用户本人克隆；同段文本盲听 | 百炼 WebSocket/HTTP；克隆音色创建文档列为免费，合成仍收费，实际账户资格需确认 |
| TTS / 语音克隆 | 阿里 `qwen-audio-3.1-tts-flash` | 实时/非实时 TTS；声音克隆、设计和指令控制 | 低延迟语音回复、方言/情绪指令控制、音色一致性 | 百炼 WebSocket/HTTP；voice/model 必须匹配，声音上传需用户授权 |
| TTS / 克隆 | 火山 `seed-tts-2.0` + `seed-icl-2.0` | 2.0 合成音色与复刻音色分别调用；流式 WebSocket；多语种/方言；声音复刻 V3 注册的音色可跨多个产品使用 | 和 CosyVoice、MiniMax 对比中文表达、克隆相似度、首包时间、断句稳定性 | 火山 API；需开通对应服务/音色槽位，试用额度/训练机会以账号控制台为准 |
| TTS / 克隆 | MiniMax `speech-2.8-hd` / `speech-2.8-turbo` | 2.8 HD 主打细腻拟真与声音标签（呼吸、语气词等）；Turbo 面向低延迟；声音克隆 | 比较真实口语感、情绪/语气词、流式首包和克隆稳定性 | MiniMax API；并非免费承诺。走查文档时应核实官方账户所在区域和最新 API ID |
| TTS / 多人对话 | Google Cloud Gemini TTS (`gemini-3.1-flash-tts-preview`, `gemini-2.5-pro-tts`) | 自然语言控制风格/语速/口音/情绪；多说话人合成；可流式 PCM | 适合做多角色对话 TTS / 数字人，不是 K 歌 ASR 基线 | Google Cloud；新型号可能 Preview，区域、配额和可用地区需核实 |
| 实时 ASR | ElevenLabs `scribe_v2_realtime` | WebSocket 实时 partial/committed 文本；Scribe v2 系列有实体检测、词级时间戳、说话人分离等能力 | 跨区域 ASR 对照、实时延迟与英文/混合语言 | 海外云 API，中文 K 歌场景要先做小样；隐私/数据保留参数需确认 |
| ASR | Google Cloud Chirp 3 | 85+ 语言/变体；流式与文件；模型适配可偏置特定词；说话人分离 | 国际云 ASR 基线；热词/歌名适配能力 | Google Cloud Speech-to-Text V2；先核对目标区域和普通话/嘈杂音频支持情况 |
| 端到端 S2S | 阿里 `qwen-audio-3.1-realtime-plus` / `qwen3.5-omni-plus` / `qwen3.8-omni-flash-realtime` | 语音输入到语音输出；模型目录显示当前有可调用型号 | 对话自然度、首音延迟、插话打断、工具调用；作为完整 Agent 路线对照 | 百炼实时 API；能力随具体 ID 不同，测试前检查视觉、Function Calling、WebRTC/AOQ 支持矩阵 |

## 推荐的走查顺序

### 现有接入基线（代码核对）

- 级联实时 ASR 默认是 DashScope WebSocket，模型默认 `qwen-audio-3.0-asr-flash-streaming`；可通过配置切换受支持的 Qwen Audio 3.1 流式模型。适配器按 100 ms PCM16 音频帧发送，并把句子级 partial/final 聚合成转写。
- 现有级联 STT 插件还包括 faster-whisper、FireRed、Hojo、Ming、R2T2；其中 R2T2 是稳定前缀流式 sidecar。ASR 模型目录/README 中提到的能力不能当成级联 API 已集成。
- 配置代码明确说明：`qwen-audio-3.1-asr-flash` / `filetrans` 是 HTTP，不能放进当前 WebSocket 级联；`qwen3-asr-flash-realtime` 也不是当前 DashScope duplex ASR 协议。Fun-ASR 快照存在将下线的版本，因此新增适配前必须重新检查模型 ID 与协议，不沿用旧快照。
- 所以第一轮不应先写一堆新 provider：先用现有 DashScope Qwen 3.1 和 R2T2 跑 K 歌评测台；Fun-ASR、Qwen3-ASR、火山 ASR 仅在拿到对应服务协议/可用凭证后再实现隔离适配器。

代码入口：`server/src/voice/cascade/adapters/stt.mjs`、`server/src/core/config.mjs`、`shared/voice-capability-manifest.mjs`。

### A. K 歌 ASR / 指令识别

1. 锁定一个真实房间音频集：近讲、伴奏强、人声被盖、多人插话、远场、歌曲名/歌手名热词、中英夹杂各留样本；逐段人工标注金标。
2. 第一轮测 `qwen-audio-3.1-asr-flash-streaming`、`fun-asr-realtime`、`qwen3-asr-flash-realtime`、`SenseVoiceSmall`。线上三个用同一 WebSocket 音频分块、采样率、VAD/静音尾长；SenseVoice 作为本地/服务化对照。
3. 每段跑 Raw 与 RE-USE enhancement 两路。记录增强前后识别文本、首字/稳定字/最终结果时延、WER/CER、歌名实体准确率、意图分类准确率、槽位完整率、误触发率。不要只看模型总 WER。
4. 再对 Qwen ASR 做同音字热词/提示上下文消融：无上下文、固定 K 歌词库、动态用户/房间上下文。避免把未进入候选的歌曲塞进热词导致虚假提升。
5. 统一进入同一个语义层：ASR N-best/partial → action 分类 → 歌曲/歌手/榜单/房间操作实体 → 对话上下文补槽 → depends_on/澄清 → JSON action。模型 ASR 与语义解析分开打分。

### B. TTS / 个人音色

1. 使用同一段经本人同意的 10–20 秒干净参考音频和同一组中文（短指令、长句、数字、中英、情绪句）。
2. 对比 CosyVoice 3.5、Qwen TTS Flash、火山 Seed TTS/ICL 2.0、MiniMax 2.8 HD/Turbo；记录 clone 创建约束、首包、总时长、字错漏、音色相似度、自然度与情绪可控性。
3. TTS 与声纹相似度分开盲听，不把自动声纹分数当成用户偏好；声音数据是否上传和保留时间必须展示给参与者。

## 关于“最新”和 API 开放状态

- 阿里百炼官方模型目录在 2026-11-03 页面列出了 Qwen Audio 3.1 ASR/TTS、Qwen Audio 3.1 Realtime、Fun-ASR、以及更新的 Qwen Omni 实时型号。具体是否已在某个地域、账户和 Workspace 开通，以控制台可选模型为准。
- ModelScope 是模型发现和开放权重的重要来源。模型卡里的 `pip install`、在线 Demo、FunASR server 示例都不是 ModelScope 托管 API 的承诺；只有模型页显示可调用的 Inference API 或厂商官方 API 文档明确提供，才记作“云 API”。
- 火山的正式文档列有 `seed-tts-2.0`、`seed-icl-2.0` 和多种流式接口；模型开通与免费训练额度受账号/控制台状态限制。
- “免费试用”“注册送额度”“训练免费”会按地区、账号和活动变化；本表不承诺零元。真人声音只用本人或取得授权的音频；先确认 API 数据处理/留存条款。

## 一手资料

- 阿里百炼 [ASR 模型选型](https://help.aliyun.com/en/model-studio/asr-model/)、[实时 ASR 模型/时间戳说明](https://help.aliyun.com/en/model-studio/real-time-speech-recognition-user-guide)、[模型目录](https://help.aliyun.com/en/model-studio/models)
- 阿里百炼 [TTS 模型目录与能力矩阵](https://help.aliyun.com/en/model-studio/tts-model/)、[声音克隆/设计](https://help.aliyun.com/en/model-studio/voice-cloning-and-voice-design)、[实时 Qwen TTS](https://help.aliyun.com/en/model-studio/interactive-process-of-qwen-tts-realtime-synthesis)
- ModelScope [SenseVoiceSmall 模型卡](https://www.modelscope.cn/models/iic/SenseVoiceSmall)、[FunASR 项目](https://github.com/modelscope/FunASR)、[ModelScope SDK/仓库说明](https://github.com/modelscope/modelscope)
- 火山引擎 [豆包语音模型列表](https://docs.volcengine.com/docs/doubao-voice/model-list?lang=zh)、[WebSocket 流式 TTS](https://docs.volcengine.com/docs/doubao-voice/unidirectional-streaming-text-to-speech-websocket?lang=zh)、[声音复刻 API V3](https://docs.volcengine.com/docs/doubao-voice/sound-replica-api-v3?lang=zh)
- MiniMax [Speech 2.8 发布说明](https://www.minimax.io/news/minimax-speech-28)、[API 文档入口](https://platform.minimax.io/docs)
- Google [Gemini TTS](https://docs.cloud.google.com/text-to-speech/docs/gemini-tts)、[Speech-to-Text / Chirp 3](https://cloud.google.com/speech-to-text)
- ElevenLabs [Scribe 实时 API](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime)、[Scribe 能力说明](https://elevenlabs.io/docs/overview/capabilities/speech-to-text/)
