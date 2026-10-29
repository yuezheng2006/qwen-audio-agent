# 本地 Silero VAD

级联语音会话支持 Silero VAD，使用 `sherpa-onnx-node` 原生 CPU 推理。当前固定使用 k2-fsa 发布的 16 kHz Silero ONNX 导出，文件 643,854 字节；SHA-256 为 `9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6`。

## 安装和启用

```sh
npm run model:install-vad
# 离线安装已下载的同一模型：
npm run model:install-vad -- /absolute/path/to/silero_vad.onnx
```

默认保存到用户模型目录的 `silero-vad/silero_vad.onnx`，支持 `QWEN_AUDIO_MODEL_DIR` 和 `CASCADE_VAD_MODEL_PATH`。安装采用完整性校验和原子替换；失败不会覆盖已有模型。会话启动时也校验模型，避免将错误 ONNX 交给原生运行库。

重启 Gateway 并开启新会话后生效。默认 `CASCADE_VAD_PROVIDER=auto`：发现本地或包内模型时尝试 Silero，否则继续能量检测。

可选配置：

```dotenv
CASCADE_VAD_PROVIDER=silero
CASCADE_VAD_SPEECH_THRESHOLD=0.5
CASCADE_VAD_MIN_SPEECH_MS=180
CASCADE_VAD_SILENCE_MS=1100
CASCADE_VAD_MAX_SPEECH_MS=12000
```

`energy` 强制采用原能量检测；`silero` 加载失败时会记录日志并回退。神经网络概率阈值 `SPEECH_THRESHOLD` 与原能量阈值 `CASCADE_VAD_THRESHOLD` 是不同参数。最大讲话时长设为 0 表示不强制截断。

级联 `session.created.session.vad` 返回实际 `provider` 和 `fallbackReason`。能力面板显示可用路线，不据配置声称模型已实际加载。此次只接入级联对话，实时翻译的独立 VAD 链路仍保持原实现。

## 验证与限制

每个会话独立持有模型状态；任意 PCM 字节分包重组为 512 样本窗口，结束会话丢弃残留并释放模型引用。安装依赖已完成后，无需额外设置本机动态库路径即可运行。

本机 CPU 实测：中文系统合成语音检测到开始和结束，三个 3 秒样例（静音、1 kHz 纯音、确定性白噪声）均未触发开始。20 毫秒输入块处理耗时 P95 约 0.12 毫秒。这是有限样例的链路检查，不是人声噪声准确率基准；没有验证电视背景人声、远场轻声或重叠讲话。VAD 不等同于语义轮次检测、声纹识别或回声消除。

证据：`output/qa/2026-10-11/silero/`。原 WASM 路线试运行失败，正式实现使用原生 addon。

本轮相关回归共 44 个场景通过，修改文件 ESLint 和差异检查通过。隔离 WebSocket 会话返回 `provider: silero`、`fallbackReason: null`；本地 Gateway 重启后健康检查通过。完整多轮真人对话仍需另行验收。

## 打包

先安装模型，再运行 `npm run package:lingora-mac`。打包脚本复制通过校验的模型及许可证；模型不存在时不触发网络下载，产物仍可使用能量检测。目标平台必须安装对应的原生依赖，不能把 macOS ARM 构建产物当作跨平台运行库。

本次 Apple Silicon `.app` / `.dmg` 已重建，严格 ad-hoc 签名和 DMG 校验通过。在 `/tmp` 工作目录及精简环境变量下，包内 Node、原生 addon、包内模型成功执行静音推理；相关源码与工作区一致。模型、Silero、sherpa-onnx 和 ONNX Runtime 许可证已随包携带；尚未 Apple 公证。

来源：[模型下载与采样率](https://k2-fsa.github.io/sherpa/onnx/vad/silero-vad.html)、[官方 Node 原生 API](https://k2-fsa.github.io/sherpa/onnx/javascript-api/index.html)、[Silero 项目及 MIT 许可](https://github.com/snakers4/silero-vad)。
