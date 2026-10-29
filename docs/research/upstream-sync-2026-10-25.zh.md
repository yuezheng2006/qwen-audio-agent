# upstream 同步与 Voice Agent 对照（2026-10-25）

当前分支：`fengge-cascade`。上游：`QwenAudio/qwen-audio-agent`，`upstream/main` 的 `d2a8dc45`。相对 2026-10-21 的 `34f61be4` 落后 3 个提交，已 merge。behind=0，ahead=221。未推送。

对照材料：iRTE 2026「给语音智能体开发者的第一课」（[报名页](https://www.rtecommunity.dev/t/t_NCktElfzyqKsPA)，[议程](https://www.bagevent.com/event/9250068)）。手指指向的 16:05 场是焦智超「从零到一，构建一个爆款 Voice Agent Demo」。对应起步仓库是 [AgoraIO-Conversational-AI/agent-quickstart-nextjs](https://github.com/AgoraIO-Conversational-AI/agent-quickstart-nextjs)，文档是 [Voice agent quickstart](https://docs.agora.io/en/ai/get-started/quickstart)。

## 合入的提交

- `c9790e3b`：带 response id 的错误只结算它点名的回复（#566）。
- `546124b0`：双连接数字人客户端和可替换渲染适配器（#573）。Gateway 仍管对话，数字人只消费助手音频。
- `d2a8dc45`：Qwen Audio 3.1 使用 Smart Turn v2（#576）。

合并提交：`f90d951c`。工作区本来是脏的，用 `--merge --autostash`。stash pop 时数字人示例的未跟踪文件已经存在，stash 没丢掉，仍在 `stash@{0}`。冲突只在 `CHANGELOG.md` 和两份数字人 README：上游的新说明留下，聆界对话页的 `?digitalHuman=mock` 也留下。未把工作区另提成功能提交。未跑完整测试。

## 我们能做得更好的地方

声网这场 Demo 的形状是：浏览器收音，云上固定跑 ASR → LLM → TTS，再用 RTC 送回来。五分钟能开口。它强在传输、电话和现成延迟数字。

聆界已经分开、而且不该收成那一条云链路的能力：

- 级联前台自己换 STT、LLM、TTS。印尼语、泰语、越南语可以选 Qwen3-ASR、Fun-ASR-MLT-Nano 或 Dolphin，不绑声网默认识别。
- 音色是 Voice Studio 的档案和复刻，不是 starter 里的固定供应商音色。
- 记忆能看、能改、能忘、能导出；情节记忆单独记。声网把记忆放在另一场分享里，starter 里没有。
- 唤醒词、本地听写、本地识别可以不把整段对话交给云。
- 打断：Qwen Audio 3.1 用上游的 `smart_turn_v2`。级联里的本地 ONNX 只在 Cascade 会话生效，不改 DashScope 的 session。对话页的 Mock 数字人改用上游频谱渲染器，吃同一段 24 kHz 回复 PCM。

声网仍然更适合当参考、不要假装我们已经超过的部分：音频 QoS、SIP 接电话、硬件远场、starter 里按阶段展示的 `AGENT_METRICS`。这些本仓没有对等实现。
