# 社区反馈复盘：Hojo-ASR 与 VoiceStudio（2026-09）

日期：2026-09-04  
性质：用户对**其他产品**的公开好评抽取，供本仓语音工作室与 cascade 前台对照。不改变产品定位。

相关文档：

- [VoiceStudio 仓库分析](voicestudio-analysis.zh.md)
- [实时语音 Agent 建设参考](voice-agent-landscape-zh.md)
- [Agent / Platform 解耦规范](../architecture/platform-agent-seam.zh.md)
- 启动台：[2026-08-11 Voice Studio Launchpad](../superpowers/specs/2026-08-11-voice-studio-launchpad-design.md)

## 结论

用户夸的不是「又一个开源模型」或「又一个桌面套壳」。两段反馈落在同一条价值链上：

1. **听懂真实世界的口语**（Hojo-ASR-Multi-V1）：开源 LLM 当语音系统的语义大脑，方言、嘈杂、混说比刷榜更重要。
2. **把声音生产留在本机**（VoiceStudio）：零账号、零 API Key、零按量计费；相对 ElevenLabs 的核心价值是隐私与控制，不是更便宜。

本仓主产品仍是**始终在场的实时语音 Agent**。语音工作室是 Agent 的声音资产与制作层，不是要把产品改成 VoiceStudio。可吸收的是叙事、数据边界、任务面完整度，以及 cascade STT 的本地 LLM-ASR 档位。

## 来源 A：Hojo-ASR-Multi-V1（模型层）

对象：<https://huggingface.co/HojoAI/Hojo-ASR-Multi-V1> · <https://github.com/HojoAI/Hojo-ASR>  
许可：Apache 2.0  
权重：约 12GB 合并 `safetensors`；宣传单卡 16GB+ 可跑批量推理。

用户原话里真正被点名的卖点：

| 用户在夸什么 | 技术含义 | 对本仓的含义 |
| --- | --- | --- |
| Qwen3 对开源的贡献远不止微调和自部署 | Encoder-Adapter-LLM，Qwen3-4B 做解码器 | cascade / S2S 叙事应从「接了个 ASR API」升级为「开源 LLM 当语义大脑」 |
| 前端复用 Qwen3-Omni 声学特征 + 轻量 Adapter | 锁住细粒度发音/口音，再接入 256K 与 non-thinking | 本地 STT 优先走 Qwen 声学栈，而不是另起一套专用编码器 |
| 不为虚高刷榜，专为落地 | RL 针对嘈杂、吞音连读、口语修正、中英混说 | 评测与 demo 应用方言、噪声、混说，而不是只报 LibriSpeech |
| 普通话/英语 + 四川话/广东话 + 9 语 | 覆盖面是产品信任，不是语言数竞赛 | 中英稳定后，方言是下一档可感知差异 |
| 13 个德法意西葡公开集平均 WER 3.54 | 作者自评，叫板 Azure / ElevenLabs | 可引用为生态证据；接入前必须自测流式延迟与 GPU 占用 |
| 12GB / Apache 2.0 / 16GB 显存 | 「我真的能跑」 | 本地引擎要写清硬件门槛，禁止静默降级到云端 |

架构（公开描述，非本仓实现）：

```text
Whisper 特征提取
    → Qwen3-Omni 音频编码器
    → 多帧声学融合 + 轻量 Adapter（Conformer）
    → Qwen3-4B Instruct 解码成文本
```

这与 Open ASR Leaderboard 顶部路线同构（Canary-Qwen、Granite-Speech、Phi-4-Multimodal）：ASR 不再是独立专用模型，而是 LLM 的听写头。

### 不建议立刻做的

- 不要把 12GB 合并权重打进桌面安装包或 Node Gateway。
- 不要用离线 WER 替代实时 cascade 的 partial/final、打断和尾包超时。
- 不要把「叫板 Azure」写进本仓营销，除非我们自己复现评测协议。

### 建议的接入形状

现有 cascade STT 合同已经是 `createRecognizer` + `STT_PROVIDERS`（DashScope 默认，faster-whisper 插件）。Hojo / Qwen3-ASR 应作为**同合同的 sidecar provider**：

```text
speech.transcribe
  provider: dashscope | faster-whisper | qwen3-asr-sidecar | hojo-asr-sidecar
  data_policy: local_only | cloud_ok
  streaming: partial + final
```

主 Agent 不 import PyTorch。模型按需下载，能力矩阵声明 GPU、语言、是否支持流式。不可用时明确失败，禁止静默切回云端。

## 来源 B：VoiceStudio（产品层）

对象：<https://github.com/debpalash/VoiceStudio>  
许可：AGPL-3.0（只借鉴 IA / 协议，不搬代码）  
形态：Tauri + React + FastAPI；16 TTS · 11 ASR；宣传 646 语是**全引擎合计**。

用户原话里的六件事：

1. 用一小段录音克隆声音  
2. 按年龄、口音、语气设计新声音  
3. 视频转录、翻译、配音  
4. 系统级语音输入和实时转写  
5. PDF / EPUB / 脚本做成多人有声书  
6. 本地 API 或 MCP 交给其他 Agent 调用  

外加一句比功能清单更重要的价值判断：

> 相对 ElevenLabs 最大的价值不是便宜一点，而是语音生产终于可以完全本地化。

用户自己也补了诚实边界：Beta、首次要下模型、建议 16GB 内存 + 20GB SSD、646 语不是每个模型都能覆盖。

### 与本仓 Voice Studio 对照（2026-09-04 代码）

启动台见 `web/src/voice-studio-launchpad.js`。

| 用户任务 | VoiceStudio 宣传 | 本仓现状 | 差距性质 |
| --- | --- | --- | --- |
| 克隆 | 本地引擎 enroll | `clone` live；DashScope 云端 enroll 为主，GUI 仍偏 Voice ID | 数据边界：默认音频离机 |
| 声音设计 | 描述式生成 | `design` soon | 能力缺失 |
| 视频配音 | 转录→翻译→配音 | `dub` live，`MediaWorkspacePanel` 有 job 阶段 | 管线有了，引擎仍偏本机 `macos-say` / 云 TTS |
| 系统听写 | OS 快捷键 + 回填 | `dictation` soon | 能力缺失；桌面已有唤醒词，但不是全局输入法 |
| 有声书 | PDF/EPUB 多人朗读 | `audiobook` live，实际 jump 到微信读书朗读 | 任务名对齐，制作深度不够 |
| 多角色故事 | 多音色对戏 | `stories` soon | 能力缺失 |
| Agent 调用 | OpenAI-compat audio + MCP | 前台 MCP Client、后台 ACP；**没有**对外语音平台 API | 方向已写在 platform-agent-seam，未落地 |
| 零账号零 Key | 本地模型 | 默认 DashScope Key；S2S 全本地是可选前台 | 默认路径仍是云 |
| 声音留在电脑 | 本地优先，远程显式授权 | 规范已写；UI 未把「是否离机」做成一等状态 | 信任提示不足 |

## 用户反馈里的稳定模式

把两段材料压成可复用原则（以后看新竞品也按这五条扫）：

1. **语义大脑，不是声学玩具。** 用户已经能听懂 Encoder-Adapter-LLM；「接了 Qwen」要比「又一个微调」更有说服力。
2. **落地场景 > 公开榜。** 噪声、方言、吞音、混说被点名为「不为刷榜」。
3. **本地化是信任，不是折扣。** 对标 ElevenLabs 时不要打价格，打数据不出本机。
4. **任务面要能讲完一个工作。** 克隆 / 设计 / 配音 / 听写 / 有声书 / 给 Agent 调用，缺一块用户就会觉得「还不是工作室」。
5. **诚实门槛。** 模型体积、内存、SSD、语言合计口径，用户会主动写进好评里；夸大覆盖会反噬。

## 明确不照搬

与既有 VoiceStudio 分析一致，此处再钉死：

- 不把 16 TTS / 11 ASR / 646 语当作早期目标。
- 不把 Agent 退化成语音生产工具。
- 不把 AGPL 实现或 PyTorch 引擎矩阵搬进 Node Gateway。
- 不把 Hojo 离线 batch WER 当作实时对话 SLA。

## 对本仓的优先参考（不做本期实现承诺）

P0 叙事与信任：

1. 启动台与设置里，对云端 ASR/TTS 标明「音频离开本机」；本地 sidecar 标明硬件门槛。
2. 对外介绍 cascade 时，把 Qwen3-Omni / Qwen3-ASR / 可选 LLM 解码器写成「语义大脑」，而不是供应商列表。

P1 能力合同（已有缝，补 provider）：

3. cascade STT 增加本地 LLM-ASR sidecar 档位（Qwen3-ASR 优先，Hojo 作可选 Apache 引擎）。
4. 对外 `speech.transcribe` / `speech.synthesize` / `speech.clone` 走 platform capability；需要时再加 OpenAI-compat 与 MCP Server，让其他 Agent 调用**我们**，而不是我们去调 VoiceStudio。

P2 任务面补齐（保持「磁贴先于整仓移植」）：

5. 声音设计、系统听写、多人有声书/故事：先补合同与假适配器，再接引擎。
6. 有声书磁贴不要只跳转阅读器；至少讲清「朗读一本书」与「制作有声书」的差别。

## 数字备忘（作者自评，未由本仓复现）

Hojo-ASR-Multi-V1 在覆盖德法意西葡的 13 个公开集（CoVoST / MLS / FLEURS）上公布的 WER：3.85、4.08、4.53、2.95、3.33、2.44、5.35、2.30、3.27、3.31、2.66、4.07、3.61；算术平均 **3.52**，与宣传的 3.54 一致（四舍五入）。
