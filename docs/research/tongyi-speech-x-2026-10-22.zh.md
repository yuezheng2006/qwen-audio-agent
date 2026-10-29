# 通义语音 X 账号想法（2026-10-22）

账号：[@TONGYI_SpeechAI](https://x.com/TONGYI_SpeechAI)，显示名 Alibaba_SpeechAI。2026-10-22 用 twitter-cli 读取最近原创帖（`user-posts -n 25`，2026-09-18 至 2026-10-21，无纯转推），并展开 2026-10-21 自线程 [2112815751891751386](https://x.com/TONGYI_SpeechAI/status/2112815751891751386)。论文：[arXiv:2609.25176](https://arxiv.org/abs/2609.25176)。项目页：[qwen-audio-3.1-realtime](https://qwenaudio.github.io/qwen-audio-3.1-realtime/)。Harness 链接指向 [QwenAudio/qwen-audio-agent](https://github.com/QwenAudio/qwen-audio-agent)。

本 fork 默认实时模型是 `qwen-audio-3.1-realtime-plus`。下面每条先记他们说了什么，再记本仓库已经有的运行时，以及仍只是论文或训练主张的部分。不记价格，不新造模型 ID。

## 边说边听

他们说实时对话不是 ASR + LLM + TTS 粘在一起：模型要在说话时继续收听，并由全双工决策模型决定继续听、开口、停止或恢复；另一条语音到文本路径生成内容，再由上下文相关的渲染器流式出声。

本 fork 的 macOS TUI 用 CoreAudio 回声消除，播报时麦克风保持打开。Linux / Windows 默认为半双工，播放时停麦，可用 `/interrupt`。WebUI 文案写了全双工，选型文档仍把「原生实时对话」和「全双工已实测」分开。仓库里没有他们描述的那套决策模型；`smart_turn` 只是现有 Realtime 协议上的话轮结束判断。

## 打断

他们说人会中途改口、插话，系统要处理 barge-in。10 月 21 日帖称全双工更稳，误响应更低、接入更快。论文第 6.4 节用 Full-Duplex-Bench 和自建 Qwen-Audio-FDB 评测停顿、轮替、打断、附和和背景人声，这些是模型评测。

级联路径已有带回声判断的 barge-in，会把强重叠当回声而不是插话。说话打断停的是当前播报。全双工误响应率和接入延迟没有在本客户端上复测。

## 前台说话，后台办事

他们说长任务时前台继续说话，后台 agent 并行计划、执行、观察和修改；用户可随时打断或加约束，结果在合适的时机回来。

这就是本仓库的编排：`spawn_thinking` 不等待完成，用户可以接着说；结果等到安全的插入窗口再播；追问走 `update_agent_task`，不隐式取消已有工作；终止要用 `cancel_agent_task`。论文第 7 节写的是同一分工，并写明该系统与 3.1 模型评测分开。路由实验的音频前台是 Qwen-Audio-3.0-Realtime，工具是模拟的，语音是合成的，而且没有测量正式的异步生命周期。论文表 14 的混合路由任务成功率 91.04% 属于这次 3.0 前台实验，不是本 fork 在 3.1 Plus 上的测量。线程里有人问「工具进行中加约束是取消重规划、在飞调整，还是先做完当前步」，已抓取的回复里账号没有回答。

## 工具要做完，不只是打出格式

他们说工具调用格式只是第一步；自演化环境构造任务、跑 rollout、打分，再用多粒度 GRPO，让模型学会用工具并完成任务。

本 fork 由 Gateway 执行工具并回传结果，任务记录有排队、运行、完成、失败、取消。这是运行时状态，不是训练环。仓库里没有自演化环境或 GRPO。短请求可以在前台直接调工具；未配置后台时不提供 `spawn_thinking`。

## 共情与人设

他们报 EchoMind 4.03，并给出角色扮演相关分数。论文相对 3.0：EchoMind 从 3.70 到 4.03；CharacterEval、PersonaCross 等也有涨幅，但 SeedDuplex 在其中几项更高。这些是评测分数。

本 fork 有 `ASSISTANT.md`、`persona_skill` 和用户偏好文档。人设和记忆不能改工具、权限或安全规则，这和论文第 7.4 节描述的分层一致，那一节写明分工来自开源 Qwen-Audio-Agent。没有把 EchoMind 分数当成产品行为。

## 多语言

10 月 21 日帖报多语言 BBA 88.1%。论文写 3.1 的 BBA 宏平均比 3.0 高 6.4 个百分点，到 88.1，阿拉伯语、泰语、越南语涨幅最大。10 月 8 日另称 `Qwen-Audio-3.1-TTS` 可换语言和方言，并用提示控制情绪、语速和风格。9 月 28 日把 ASR、TTS、Realtime，以及 TTS-Next、ASR-Next 说成一套栈。

本 fork 默认对话模型是 `qwen-audio-3.1-realtime-plus`，目录里还可调用的官方 ID 包括 `qwen-audio-3.1-tts-flash` 和 `qwen-audio-3.1-tts-next`。BBA 分数不是本仓库测的。ASR-Next 仍只有技术报告，没有百炼模型 ID，不调用。方言和情绪提示没有在本笔记里当成已验收行为。

## Harness 和模型分开

他们把论文、项目页和 Voice Agent Harness 分成三条链接。论文图 6 的说明写：这套 harness 与 Qwen-Audio-3.1-Realtime 分开评测。结论里写路由研究用的是 3.0 前台。

本 fork 就是这条 harness 的产品运行时，默认前台已换成 3.1 Plus。3.0 Plus / Flash 仍可显式选用，已写明的 3.0 配置不会自动改成 3.1。不能把 3.1 的模型表和 3.0 前台的 harness 路由表加成同一次实验。

## 更早的反复主题

10 月 20 日流式 ASR 帖（[2112451689521533227](https://x.com/TONGYI_SpeechAI/status/2112451689521533227)）：不能等整句，也不能看见未来；要在准确率和更早吐字之间取舍；评测应看吐字延迟、稳定性、效率和修订率，不只看 WER。本 fork 有级联流式识别，没有这套评测。

10 月 14 日和 9 月 18 日的 ConsensusBench（[arXiv:2609.04648](https://arxiv.org/abs/2609.04648)）、MNCE codec TTS、MosaicAudio 视频到音频，是训练或生成论文，不是本产品的运行时。10 月 8 日有 TTS 榜单和降价帖，价格不记。
