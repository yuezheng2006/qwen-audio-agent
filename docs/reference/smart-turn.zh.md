# 本地 Smart Turn 语义轮次检测

Cascade 已接入 Pipecat Smart Turn v3.2 CPU ONNX 模型（BSD-2-Clause）。
它接在 Silero / Energy VAD 停顿检测之后，读取当前轮次最近 8 秒的 16 kHz 单声道 PCM。
与官方实现一致：不足 8 秒左侧补零、全窗口归一化、Whisper 80×800 log-mel 特征。
音频特征和 ONNX 推理在独立 Worker 内完成，不上传音频，无需 Python。

## 安装与启用

```sh
npm run model:install-smart-turn
# 可用本地官方模型文件离线安装：
npm run model:install-smart-turn -- /path/to/smart-turn-v3.2-cpu.onnx
```

安装后重启 Gateway；默认 `CASCADE_TURN_DETECTION=auto` 自动启用本地模型。
安装器固定官方 Pipecat commit `53d313b176f65246e451282d5d03537574f54835`，验证 SHA-256：
`2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f`。
现有正确模型不会重复下载；损坏下载不会覆盖已有文件。

| 环境变量 | 默认值 | 含义 |
| --- | --- | --- |
| `CASCADE_TURN_DETECTION` | `auto` | `off` 关闭；`smart-turn` 显式启用，缺模型报告原因 |
| `CASCADE_SMART_TURN_MODEL_PATH` | 用户模型目录，或应用内置路径 | 固定版本的本地 ONNX 文件 |
| `CASCADE_SMART_TURN_THRESHOLD` | `0.5` | 完成概率严格大于阈值才判定说完 |
| `CASCADE_SMART_TURN_TIMEOUT_MS` | `1000` | 单次推理期限，超时关闭该会话 Worker，回退 VAD |
| `CASCADE_SMART_TURN_MAX_WAIT_MS` | `2000` | 未完成判断之后额外等待的上限 |

VAD 的 `CASCADE_VAD_SILENCE_MS` 仍控制启动判断前的静音时长。
模型未完成首次加载时暂用 VAD；加载完成后自动启用，初始化最长 10 秒。
`session.created.session.turn_detection` 提供初始 provider、ready、fallbackReason；
`cascade.turn_decision` 提供每次判断的 probability / complete 或 fallbackReason。
这些是级联协议诊断字段，目前没有独立的 GUI 设置面板。

## 会话行为

- 判断未完成：保持同一 ASR 连接、item ID、音频与记忆上下文，等待用户继续。
- 再次开口：取消额外等待并作废旧异步结果；下次停顿使用同一轮次音频。
- 判断完成：结束 ASR 并进入现有 LLM / TTS 链路。
- VAD 最大讲话时长、模型异常、推理超时：回退既有结束流程。
- 连续跨段保留的单轮音频最多 60 秒；关闭会话会释放 Worker 并丢弃晚到结果。
- 显式“暂停 / 等一下”等指令的流式打断机制保持有效。

只影响 Cascade 语音会话；云端端到端会话与翻译链路不使用该判断。
Qwen Audio 3.1 Realtime 的轮次由上游会话字段 `turn_detection: smart_turn_v2` 决定，不读取这个本地 ONNX，也不要把它写进 DashScope 的 session。
它只判断轮次完成，不提供情绪、拒识、工具调用或声纹判断。

## 验证与打包

2026-10-12：119 项级联与能力清单测试通过，包含未完成等待、续讲话、过期结果、关闭、异常回退。
实际 ONNX Worker 对已有 macOS 合成中文样本完成推理，热推理 5 次约 49–64 ms，完成概率约 0.949。
与官方 Python 特征提取对比，最大特征误差约 0.0000101；两端统一 ONNX Runtime 1.21.0 后，完成概率一致。
实际 Worker 的 1 ms 超时与缺模型回退验证通过。
证据位于 `output/qa/2026-10-12/smart-turn/`。
以上不是真人人声准确率评测；噪声、口音、句中停顿仍需真实音频集验证。

Lingora 打包脚本会校验并带入已安装模型、许可证和 Node 推理依赖。
没有安装模型的构建继续使用 VAD，不会在首次会话中自动下载。

本次已生成 `Lingora_0.1.0_aarch64.dmg`，严格代码签名检查和 DMG 校验通过。
从 `/tmp` 使用包内 Node、模型与依赖实测推理通过，概率与开发环境一致。
应用使用本地 ad-hoc 签名，尚未进行 Apple 公证。
