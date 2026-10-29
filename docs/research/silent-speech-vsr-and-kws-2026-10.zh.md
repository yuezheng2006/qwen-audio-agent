# 静默语音输入与 KWS 调研（2026-10）

本文把两类容易混淆的能力分开：

- **KWS / Wake Word**：持续监听短关键词，命中后唤醒会话。
- **VSR / AVSR**：从嘴部视频，或嘴部视频加轻声耳语，恢复连续文字。

证据状态：`已核验` 表示仓库代码、配置或官方文档可以直接证明；`上游声称` 表示只有项目说明，尚未在本机复测；`未验证` 表示一手材料不足或相互冲突。

## LipFlow：静默听写候选

核验基线为 LipFlow 主分支提交 [`56d22f8`](https://github.com/amywork777/lipflow/tree/56d22f8522da62f0e76c33e1e94b9da0183954a6)（2026-10-03）。

| 项目 | 结论 | 证据状态 |
| --- | --- | --- |
| 纯视觉输入 | 默认不使用麦克风；摄像头裁剪嘴部 ROI，经 VSR 输出文本 | 已核验：[README](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/README.md)、[VSR 实现](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/lipflow/vsr.py) |
| 三桌面平台 | Windows/Linux 有平台代码和 CI；README 声称支持 Apple Silicon macOS 13+、Windows 10/11、Linux x64 | 部分已核验；完整硬件范围为上游声称 |
| 首次准备 | 下载约 1.2 GB VSR/语言/人脸模型；采集 24 句，其中 6 句 held-out，个性化模型只有更好才保存 | 已核验：[practice.py](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/lipflow/practice.py)、[dictation.py](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/lipflow/dictation.py) |
| “约 8 分钟” | README 与引导界面给出的预计时间，其中训练约 5 分钟 | 上游声称；没有跨设备计时结果 |
| 耳语模式 | 嘴型加 16 kHz 轻声耳语，另下载约 1.8 GB AV 模型 | 已核验：[av.py](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/lipflow/av.py) |
| WER 31.9%→6.9% | 精确数字只在 README 出现，仓库没有对应 fixture、结果文件或复现实验 | 上游声称，不能作为产品 SLA |
| 候选清理 | 当前代码可把 N-best 交给 Claude、Codex CLI、MLX Qwen3-0.6B、Ollama 或规则后处理 | 已核验：[cleanup.py](https://github.com/amywork777/lipflow/blob/56d22f8522da62f0e76c33e1e94b9da0183954a6/lipflow/cleanup.py) |
| 候选数量 | README 写 top-3，macOS/Windows 当前实现使用 `nbest=5` | 文档与实现冲突，以当前代码 top-5 为准 |
| 数据边界 | VSR、MLX、Ollama、规则路径可留在本机；Claude/Codex 路径可能发送候选、上下文和个人词汇 | 已核验；界面必须随 backend 显示边界 |
| 中文 | 当前权重、词表、训练句与清理提示面向英语 | 未验证中文能力 |
| 许可 | 项目代码 MIT，vendored 部分包含 Apache-2.0；项目要求 LRS3 下载权重按非商业研究处理 | 代码许可已核验；权重商业分发需单独法务确认 |

### 建议能力 ID

- `speech.vsr`：纯视觉连续文字识别。
- `speech.avsr.whisper`：嘴型与轻声耳语融合识别。
- `speech.silent_dictation`：按键采集并向当前光标回填文字的工作流。
- `speech.transcript_rerank`：N-best、个人词汇和上下文的受限重排。
- `speech.vsr.calibration`：24 句采集、held-out 验收与个性化。

### 集成边界

先作为可选 Python sidecar/插件，不复制 LipFlow 的托盘、热键、剪贴板和权限 UI。Desktop 负责摄像头/麦克风权限、按键与会话；Worker 只返回 raw N-best、最终文本和验证回执。候选文本必须作为不可信听写输入处理，不能直接成为工具指令。模型安装应单独展示体积、哈希、来源与许可，并使用以下生命周期：

```text
supported → worker-installed → weights-installed → camera-ready
→ calibrated → reference-verified → live-device-verified
```

## KWS 方案对比

| 方案 | 三桌面平台 | 中文与自定义词 | 流式与资源 | 许可、离线与维护 | 结论 |
| --- | --- | --- | --- | --- | --- |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | macOS / Windows / Linux | 中文与中英模型；运行时换 keyword，无需重训 | 真流式；chunk-8/16 约 160/320 ms 算法延迟；3–3.3M 参数；常规模型包约 32.7 MB | Apache-2.0 代码，本地推理，维护活跃；具体预训练权重仍需逐项核验 | **当前默认方案** |
| [openWakeWord](https://github.com/dscripka/openWakeWord) | 官方明确 Linux/Windows；macOS 未明确承诺 | 当前仅英语；自定义词需训练 | 80 ms 帧；树莓派 3 单核可并行 15–20 模型 | 代码 Apache-2.0；官方模型 CC BY-NC-SA 4.0；维护中等 | 英语实验，不做默认 |
| [Porcupine](https://github.com/Picovoice/porcupine) | macOS / Windows / Linux，另有移动端/MCU | 支持 Mandarin；自定义词通过云端 Console/Model API | 连续逐帧；桌面引擎和语言参数体积较小；无统一触发延迟指标 | 运行离线但需要 AccessKey；SDK、模型和商用受服务条款约束 | 商业质量/功耗 benchmark |
| [WeKWS](https://github.com/wenet-e2e/wekws) | 官方验证 x86、Android、树莓派；无完整三桌面交付承诺 | 有中文 recipe；需训练/微调 | 因果卷积流式，TorchScript/ONNX，FP32/INT8 | Apache-2.0，本地推理，仍活跃；产品化程度较低 | 未来自研中文品牌词路线 |
| [Mycroft Precise](https://github.com/MycroftAI/mycroft-precise) | 官方主要 Linux x86_64 / Raspberry Pi | 自定义需训练；无中文质量证据 | 流式，但依赖 TensorFlow 1.13/Keras 旧栈 | Apache-2.0，本地；最新正式版为 2019，近乎休眠 | 不建议新接入 |

sherpa-onnx 的详细模型资料见[官方 KWS 文档](https://k2-fsa.github.io/sherpa/onnx/kws/index.html)与[预训练模型目录](https://csukuangfj.github.io/sherpa/onnx/kws/pretrained_models/index.html)。

## 当前产品与本机验证

当前 Desktop 已实现：

- `sherpa-onnx` 独立 Worker，不阻塞 Electron 主线程；
- `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20`；
- 16 kHz PCM、CPU 单线程，默认“你好千问”，支持自定义中英文唤醒词；
- 官方模型包下载、SHA-256 校验和本地缓存；
- 休眠音频只送本机 Worker，不进入 Gateway 或云端。

2026-10-04 本机验证：

- 在临时目录完成真实模型下载与 SHA-256 校验；
- sherpa-onnx 引擎和 stream 创建成功；
- 首次下载、解包、加载合计约 76.9 秒；
- 100 ms 静音 PCM16 帧推理成功且未误触发；
- Desktop KWS runtime / PCM 转换单测 3/3 通过。

这证明了模型供应链、原生运行时和基本推理路径可用；因为没有同一说话人的“你好千问”正样本与统一噪声集，**尚未验证真实命中率、FAR、FRR、CPU/RSS 和耗电**。下一步应建立统一基准集，对 sherpa-onnx、Porcupine 和 WeKWS 测试相同设备、距离、噪声与说话人条件。


## 2026-10-06：自定义唤醒词与本地运行补齐

桌面设置 → 语音唤醒，可填写 1–8 个词（逗号分隔，例如 `你好千问,小峰小峰,Hey assistant`），设置阈值 0.05–0.95，默认 0.25。保存后 Worker 自动重载，状态显示准备中、就绪或具体错误。

客户端配置字段：`QWEN_AUDIO_WAKE_WORD_PHRASES`、`QWEN_AUDIO_WAKE_WORD_THRESHOLD`。它们与开关一样仅属于 Desktop，不传到 Gateway/云端。首次下载模型，之后本地离线识别。

中文通过 pinyin-pro 在本机生成带调拼音，英文使用同一固定哈希模型包内的 `en.phone`，再逐个验证 token。遇到未收录英文词会报错，不静默替换成默认唤醒词；多音字按词组推断，仍需实际试读。转换协议见 [sherpa-onnx 官方说明](https://k2-fsa.github.io/sherpa/onnx/kws/pretrained_models/index.html#customize-your-own-keywords)。

Worker 有 1.5 秒触发冷却、8 帧未确认消息上限；丢帧后重置解码上下文，避免跨音频缺口拼接关键词。旧 Worker 的迟到事件不再触发唤醒。状态“就绪”只表示引擎加载，不能当作 FAR/FRR 测试通过。

原有仅缓存四个模型文件的安装会补下载包含英文词典的官方包。下载新增五分钟超时，失败原因在设置页可见，重新启用可重试。


### 本轮可复现实测（macOS，2026-10-06）

官方模型归档 SHA-256：`68447f4fbc67e70eee3a93961f36e81e98f47aef73ce7e7ca00885c6cd3616a6`，本次下载核验一致。使用当前 sherpa-onnx Worker 同一 detector 实现，阈值 0.25、16 kHz 输入：

| 输入 | 配置词 | 检测次数 | 结论 |
| --- | --- | ---: | --- |
| macOS Tingting 合成“小峰小峰”（1198.5 ms） | 小峰小峰 | 1 | 自定义中文词进入真实模型并命中 |
| macOS Tingting 合成无关天气/散步句（3279.1875 ms） | 小峰小峰 | 0 | 此单个负样本未误触发 |
| 10 秒数字静音 | 小峰小峰 | 0 | 静音未触发 |
| 官方包 `test_wavs/en_0.wav`（6625 ms） | LIGHT UP | 1 | 英文词典转换与真实模型路径命中 |
| macOS Samantha 合成“Hey assistant”（855.0625 ms） | 小峰小峰,Hey assistant | 0 | 默认阈值漏检此样本，需更换短语/试读校准 |

这是合成/官方录音冒烟测试，不是麦克风端到端、FAR/FRR、多说话人或噪声环境评测。英文任意短语不能保证无需校准即可命中。

离线复现工具：

```sh
node scripts/test/wake-word-smoke.mjs --model-root /path/to/wake-model-cache --phrases '小峰小峰' --wav /path/to/16khz-mono.wav --expect-detection
```

负样本可用 `--expect-no-detection`。脚本不打开麦克风、不上传音频，末尾补一秒静音用于排空解码；首次缺少模型时仍需下载。`ready` 状态不是声学质量认证。

### 官方长句录音回放验证（2026-10-06）

使用同一已核验归档中的 5 段官方 WAV，共约 40.12 秒不同音频。来源及关键词标注见 [官方预训练模型示例](https://k2-fsa.github.io/sherpa/onnx/kws/pretrained_models/index.html)。该页面未交代录制来源，因此这里不把它们标为已确认的真人录音。没有重新合成音频、替换模型输出或为每个样本调整阈值。

实际运行本项目 `createSherpaWakeWordDetector`：CPU、chunk-8、int8 encoder/joiner、float32 decoder，默认阈值 0.25；16 kHz PCM 按 100 ms 分帧，末尾补 1 秒静音。配置词经过本项目中文拼音/英文词典编译器，不直接使用官方预编译关键词文件。

运行依赖为 Node v24.15.0、当前已安装的 sherpa-onnx 1.13.4；本机 `node_modules/sherpa-onnx/index.js` 已有 WASM 初始化兼容修改（传入同步填充的 moduleArg）。本轮未新增或修改该补丁。因此结果仅证明当前安装环境可运行，不能当作全新 `npm ci` 或 Desktop 打包产物验收通过；干净安装的依赖兼容性仍需单独验证。

| 官方文件 | 单独配置的正例关键词 | 每词检测次数 |
| --- | --- | --- |
| `zh_3.wav` | 文森特卡索、法国 | 各 1 |
| `zh_4.wav` | 蒋友伯、女儿 | 各 1 |
| `zh_5.wav` | 周望军、落实 | 各 1 |
| `en_0.wav` | LIGHT UP | 1 |
| `en_1.wav` | LOVELY CHILD | 1 |

另外 7 组交叉反例均为 0 次：英文两段互换目标短语、三段中文分别配置 LIGHT UP、两段英文分别配置小峰小峰。2 组多词配置也各命中 1 次：`en_0.wav` 配置 `小峰小峰,LIGHT UP`；`zh_3.wav` 配置 `文森特卡索,LIGHT UP`。合计 17/17 用例符合预期，其中正例 8、反例 7、多词正例 2。多词接口返回布尔值，测试不能证明具体是哪一个词触发。

逐项输出、每段 WAV 的 SHA-256、运行环境保存在 [原始结果 JSON](./kws-official-results-2026-10-06.json)。这是小样本功能验证；这些官方示例不是独立留出测试集，不能把 17/17 当作真实场景准确率，也不能推翻上面 Hey assistant 合成样本漏检的结果。尚未验证麦克风→Worker→唤醒 UI 全链路、不同说话人、噪声、远场及长时间误唤醒率；也不证明本地 ASR/LLM/TTS 对话全链路已通过。

复现时，将官方包的 `test_wavs` 放到现有模型目录，保留缓存生成的根级 `keywords.txt`。`CACHE_ROOT` 是模型文件夹的**父目录**，不是模型文件夹本身：

```sh
node scripts/test/wake-word-official-suite.mjs /path/to/CACHE_ROOT
```

脚本先检查本地模型文件和每段录音哈希，再逐项启动实际 detector，输出 JSON；任何不符合预期的用例返回非零状态，不自动下载缺失模型或音频。音频未复制进仓库。
