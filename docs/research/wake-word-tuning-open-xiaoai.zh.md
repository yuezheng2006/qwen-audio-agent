# 自定义唤醒：借鉴 open-xiaoai 的检测调优

## 原理与取舍

自定义词通过本地编译转换成 Sherpa-ONNX 的关键词 token 序列，模型流式检测，只输出命中的关键词，不需要为每个新词重新训练。本项目继续使用当前模型的 phone+ppinyin 词表和英文发音词典；不混用参考项目的 cjkchar+bpe 编码或模型文件。

借鉴的是逐词触发阈值、可调解码候选数及错位双流检测机制，使用现有 JavaScript/Worker 架构实现。双流共用一个已加载模型，各自维护特征和解码状态，第二路从第 2560 个采样后开始（16 kHz 下为 160 ms）。任何一路命中只通知一次，两路一起重置。音频丢包后重建并释放旧流，避免把间断前后的语音接在一起。

同时修复原检测循环只在全部解码结束后读取结果的问题：现在逐解码块读取命中，避免大包中的早期关键词被后续空结果覆盖。

## 使用

在桌面设置的“语音唤醒”区域设置：

- 自定义唤醒词：例如 `你好千问,小峰小峰`。
- 唤醒阈值：默认 `0.25`。
- 单独调整唤醒词：例如 `你好千问=0.2,小峰小峰=0.3`；留空沿用统一阈值。低阈值更易触发，也可能误唤醒。
- 检测候选数：默认 `4`，范围 1–32。漏听时可依次比较 8、16。
- 双路唤醒检测：默认关闭，可选择开启。增加推理工作量，实际收益和 CPU 开销需在目标设备验证。

保存后自动重载检测 Worker。词名必须与自定义唤醒词一致，重复设置、非法阈值或候选数会被拒绝。删除某个词时同时清除其单独阈值。

对应客户端环境字段：

```dotenv
QWEN_AUDIO_WAKE_WORD_PHRASES="你好千问,小峰小峰"
QWEN_AUDIO_WAKE_WORD_THRESHOLD=0.25
QWEN_AUDIO_WAKE_WORD_KEYWORD_THRESHOLDS="你好千问=0.2,小峰小峰=0.3"
QWEN_AUDIO_WAKE_WORD_MAX_ACTIVE_PATHS=4
QWEN_AUDIO_WAKE_WORD_DUAL_STREAM=false
```

## 验证

自动化覆盖阈值编译与校验、客户端配置持久化、Worker 参数传递及重载、跨音频包的错位采样、任一路命中去重、早期命中不丢失、音频中断后状态与资源释放。

离线回放脚本现在可以比较不同配置：

```sh
node scripts/test/wake-word-smoke.mjs --model-root /path/to/cache \
  --wav /path/to/positive-16khz-mono.wav --phrases '你好千问' \
  --keyword-thresholds '你好千问=0.2' --max-active-paths 16 \
  --dual-stream --expect-detection
```

还需要回放无人喊词的电视/音乐/助手播音作为负样本，比较误唤醒次数、漏唤醒次数、检测延迟与 CPU 占用。本次没有完成真实麦克风或录音基准测试，不能据此声称识别率已提高。参考项目的测试数字不代表本项目效果。

本次不改变休眠唤醒的使用边界，也没有接入音箱硬件回采、播放中关键词打断或唤醒后向 ASR 补回音频；它们需要另行验证音频和会话交接。

## 参考

- https://github.com/OwnDing/open-xiaoai/blob/main/examples/voice-terminal/voice_terminal/kws.py
- https://github.com/OwnDing/open-xiaoai/blob/main/examples/xiaozhi/config.py
- https://k2-fsa.github.io/sherpa/onnx/kws/index.html
