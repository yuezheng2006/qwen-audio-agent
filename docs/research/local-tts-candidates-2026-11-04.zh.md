# 本地 TTS 候选评估（2026-11-04）

按当前工作设备资源筛选。本轮只记录未达门槛的候选，不加入 GUI 模型目录，也不接入运行时。

## 设备基线

- Apple M5 Pro
- 统一内存：约 48 GiB（系统报告 51,539,607,552 bytes）
- 当前工作区所在卷可用空间：约 60 GiB

## 评估

| 项目 | 上游要求与能力 | 结论 |
| --- | --- | --- |
| Kitten-TTS 2 | 1.7B；CPU 可运行；packed 权重约 954 MB，emb4 约 469 MB；支持 5–30 秒参考音频克隆。模型卡列 16 种具名语言（含中文、印地语）。权重使用 Stellon Labs Community License，Python 包另为 Apache-2.0。 | 本轮不接入。官方仅说明 CPU 可运行，未给出可据以判断该设备延迟/内存余量的量化基准；对本机 GUI 的离线合成体验尚无可靠性能证据。列为后续在同设备实测后再评估。 |
| Drama Studio / Fish Audio Drama 3 | 原生 Apple Silicon，要求 macOS 26+；约 49 GB 磁盘空间，推荐至少 64 GB 统一内存；测试设备为 M3 Max/128 GB。权重约 41.5 GB，codec 约 1.5 GB。提供本机 HTTP API、MCP、多角色长文和声音克隆。 | 不接入。当前机器约 48 GiB 统一内存，低于上游 64 GB 推荐；磁盘约 60 GiB 可用，扣除模型和 codec 后余量有限。现有 Fish 适配器仍可用于已配置的云端/自托管服务，但这不代表 Drama Studio 本机后端已集成。 |

## 许可与来源

- Kitten-TTS 2 模型卡与资源：<https://huggingface.co/KittenML/kitten-tts-2>
- Kitten-TTS 2 许可：<https://kittenml.com/license/>
- Drama Studio 上游说明（含硬件要求、API 与 Fish Audio Community License）：<https://github.com/maralski/drama-studio>

Kitten 权重商业用途受 Stellon Labs Community License 的营收/融资门槛和署名要求约束；Drama Studio 代码 Apache-2.0 不会覆盖 Fish Audio 模型权重许可。

## 再评估条件

Kitten-TTS 2 先在目标设备测量冷启动、峰值内存、生成速度、中文质量及克隆流程，再决定是否加入 GUI。Drama Studio 需满足上游内存推荐并确认 macOS 版本与磁盘空间后再评估。
