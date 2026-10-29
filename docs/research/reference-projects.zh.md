# 参考项目

维护者对照用的外部实现清单。它们不是聆界的运行时依赖，也不构成能力承诺。

未来落地场景就是两类薄应用，核心必须支持「换界面就能很快做出类似应用」：

- **在场对话**（Mural 类）
- **语音改世界**（Sketchpad 类）

产品边界见 [落地场景](../architecture/landing-scenarios.zh.md)。当前产品仍是 Voice Agent + Local AI Agent；借鉴做法，不搬产品壳。

| 项目 | 文档 | 借什么 | 不借什么 |
| --- | --- | --- | --- |
| [Chuloo/mural](https://github.com/Chuloo/mural) | [Mural](./mural-reference.zh.md) | 诚实边界、Agent 安装词、记忆可带走且密钥不进备份 | 语言课、回忆条、双原生手机客户端 |
| [dy-ma/sketchpad-live](https://github.com/dy-ma/sketchpad-live) | [Sketchpad Live](./sketchpad-live-reference.zh.md) | 会话信封、流式落地、确认后才开口、Mute / PTT / End 分离 | tldraw 白板、GPT-Live、课程卡 |
| [xiaochong/hi-kid](https://github.com/xiaochong/hi-kid) | [hi-kid](./hi-kid-reference.zh.md) | 本机语音闭环、依赖检查、听/说状态、可恢复错误 | 儿童角色、默认模型、Electron 主进程整迁 |
| [pipecat-ai/pipecat](https://github.com/pipecat-ai/pipecat) | [Pipecat](./pipecat-reference.zh.md) | 事件流、可替换 Provider、TTFS 观察 | 用 Python 框架替换 Gateway |
| [pipecat-ai/peekaboo](https://github.com/pipecat-ai/peekaboo) | [Peekaboo](../reference/peekaboo-reference.zh.md) | 唤醒后才处理、画面变化门控、权限与模型分开 | 默认后台截屏、绑定其模型 |
| [liuzhao1225/YouDub-webui](https://github.com/liuzhao1225/YouDub-webui) | [YouDub](./youdub-webui-reference.zh.md) | 媒体任务阶段、失败恢复、输出意图先行 | 整套 Python 媒体栈、独立账号体系 |
| [k2-fsa/OmniVoice](https://github.com/k2-fsa/OmniVoice) | [OmniVoice](./omnivoice-reference.zh.md) | 克隆与声音设计共用 Voice Profile | 当作默认实时 TTS |
| [debpalash/VoiceStudio](https://github.com/debpalash/VoiceStudio) | [分析](./voicestudio-analysis.zh.md) | 声音生产工作流、本地优先叙事 | 把聆界改成 VoiceStudio |
| [wquguru/dasheng](https://github.com/wquguru/dasheng) | [大声读](./dasheng-reference.zh.md) | 真流式 ASR 的 stable prefix、封闭判决与本机算术分工、mock 按 160ms 预埋错误 | 跟读课产品壳、把默认 STT 换成 R2T2、把文本匹配当发音分 |
| [niyongsheng/AudioScript](https://github.com/niyongsheng/AudioScript) | [README](https://github.com/niyongsheng/AudioScript)（MIT） | 系统播放声与麦克风分开；实时原文 + 译文 | 整应用、sherpa-onnx、悬浮窗、托盘、安装包 |

2026-09-15 新增 Mural 与 Sketchpad Live，并定为两类落地原型。记忆备份、关页与空闲释放数字人、诚实边界文案已补进参考 Web 客户端；剩余缺口见 [落地场景](../architecture/landing-scenarios.zh.md)。

2026-09-21 新增大声读（dasheng）：R2T2 听、Jev 判、本机算漏读多读。它是跟读打分参考，不是第三类落地原型；聆界仍不是语言 App。

2026-10-21 记入 AudioScript（MIT，macOS / Windows / Linux 安装包）：采集系统输出、麦克风或两者，本机 sherpa-onnx 流式识别加 opus-mt，双语悬浮字幕。聆界已有麦克风级联识别、文件转写、本地听写和实时翻译。补上的是实时翻译里的「播放内容」音源：只在浏览器列出回环输入、或用户明确选定某个输入时采集。本构建没有 ScreenCaptureKit、WASAPI loopback、Pulse / PipeWire 直接监听，也不会安装 BlackHole。


2026-10-13：[VoiceStudio / Voicebox / Yovoice / VoiceMem / SGLang Omni 最新源码同步](reference-sync-2026-10-13.zh.md)，保存固定版本、逐文件校验和稳定性移植优先项。

2026-10-21：[这台机器跑不了的模型](models-we-cannot-run-2026-10-21.zh.md)。Ming-3.0、MegaTTS3、Drama TensorFold、Qwen-Audio ASR-Next 只说明原因，不接入、不下载。

2026-10-21：[Phonon / xn-ptts](phonon-xn-ptts-2026-10-21.zh.md)。仓库是 [gradium-ai/xn-ptts](https://github.com/gradium-ai/xn-ptts)。这台 Mac 可以用它自己的 `ptts` 跑公开 31m；产品的 audio.cpp 目录和 `qwenaudio models` 装不了。不写入 catalog。
