# Qwen Audio 与 Seed Audio 接入复测报告

日期：2026-12-07（上海时间）

环境：macOS，百炼北京 Workspace，火山方舟北京；API Key 从本机配置读取，未写入报告或仓库。

## 结果摘要

| 测试 | 结果 | 实测摘要 |
| --- | --- | --- |
| Seed Audio 1.5 中文混合音频 | 通过 | 10.3 秒返回，44.1 kHz 双声道 WAV，5.70 秒音频 |
| Seed Audio 1.5 英文场景音频 | 通过 | 11.1 秒返回，44.1 kHz 双声道 WAV，6.48 秒音频 |
| Seed Audio 1.5 中文时间戳对话 | 通过 | 11.7 秒返回，44.1 kHz 双声道 WAV，7.89 秒音频 |
| Qwen Audio 3.1 TTS Flash | 通过 | `longanhuan_v3.1`，24 kHz PCM，7.52 秒，361,004 字节 WAV |
| Qwen Audio Live 3.1 Realtime Flash 前台 | 通过 | 文字输入得到“接口测试通过。”及 23,040 字节 PCM 音频；服务会话用量按至少 3 秒计 |
| Qwen Audio Live 4.0 Preview 全双工 | 通过 | 16 kHz 输入音频识别并返回 24 kHz 语音；输入字幕包含“你好，Qwen 3.1语音接口复测。”，回复字幕为“嗯，在听。哎，在呢！测试听得挺清楚，你说。”，音频 986,880 字节 |
| Qwen Audio Live Responses 后台 | 通过 | `qwen4-max` 返回“17 加 25 等于 42。”，收到 `response.completed`；会话用量 3 秒 |
| 前台函数调用 / `session.event` | 未验证 | 定向文本提示未收到函数调用事件；不能据此宣称工具调用端到端可用 |

Seed Audio 请求分别生成一条音轨，包含模型返回的 request ID、WAV 信息及 SHA-256 的机器报告保存在本机 `output/seed-audio-repeat-2026-12-06/report.json`。音频也保存在同目录，未纳入代码提交。Qwen 音频样本在 `output/` 下，同样未纳入提交。

## GUI 与代码验证

- 当前上游客户端将 Qwen Audio Live 作为 DashScope 的一个模型，通过模型目录选用；复用 `DASHSCOPE_API_KEY`，并从 Workspace ID 推导 Live WebSocket 地址。
- 媒体工作室已加入 Seed Audio 评测页，支持逐项 / 全量运行、试听和下载；API Key 从服务凭据读取。
- 本地 provider 协议单测与 TTS 配置传递测试通过。
- 后端核心相关用例 136 项通过；补充媒体路由与 provider 复测 28 项通过（其中 Qwen / Seed provider 用例重复执行）。
- Seed Audio GUI 与服务凭据测试：4 项通过；实时服务配置、模型目录和 provider 环境用例：63 项通过。
- 实时服务配置、模型目录和 provider 环境用例：63 项通过。
- Web 客户端生产构建通过。构建仍报告依赖注释提示及一个约 1.57 MB 的 JS chunk 警告。

## 已知限制

1. 项目当前沿用上游 Qwen Audio Live adapter，固定使用 `qwen-audio-4.0-realtime-preview` 全双工前台和原生 Client 任务委派；Responses 模式本次以直连 API 验证，客户端尚未提供 Responses 切换项。
2. 前台函数调用没有从真实服务收到 `session.event`，需要后续继续调整提示词或模型配置并复测；不要把函数调用能力标为已验收。
3. 全双工音频测试中，服务重复识别了一次输入短句。回复字幕完整且收到语音分片，但长时间维持连接会继续累计会话用量；测试期间观察到 20 秒用量后结束连接。
4. Seed Audio 的接口成功、文件格式和时长可自动验证；台词准确度、音色自然度、方言和混音主观质量仍需人工试听评分。

Qwen Audio Live 的 WebSocket 事件、模型配置、计费规则以[官方快速开始及产品文档](https://help.aliyun.com/zh/model-studio/qwen-audio-live)、[客户端事件文档](https://help.aliyun.com/zh/model-studio/qwen-audio-live-client-events)和[服务端事件文档](https://help.aliyun.com/zh/model-studio/qwen-audio-live-server-events)为准。北京会话按秒计费，至少 3 秒；实际价格和后台模型 token 费用以百炼控制台为准。
