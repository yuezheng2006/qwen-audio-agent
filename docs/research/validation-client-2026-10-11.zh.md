# 客户端 GUI 与音色克隆验收记录（2026-10-11）

## 当前运行状态

- 已启动 Tauri 原生客户端：`clients/lingora-desktop`，进程 `target/debug/lingora-desktop`。
- 开发前端地址：`http://127.0.0.1:5194`。原默认端口 5174 已被另一应用占用，未终止该应用。
- Gateway：`http://127.0.0.1:3101/api/health`，最终检查 HTTP 200、`ok: true`、`realtimeProvider: cascade`。
- Gateway 的外部 Agent 后端为 `not_configured`，因此启动成功不代表外部 Agent 工具链可用。
- 启动覆盖配置保存在 `/tmp/lingora-gui-qa-config.json`，可从客户端目录执行 `cargo tauri dev --config /tmp/lingora-gui-qa-config.json`。该文件属于本机临时运行配置。

## macOS 图标

将猫咪耳机图标调整为带透明外围的圆角方形，重新生成 PNG、ICNS 和各尺寸打包资产。源 PNG、ICNS 的 1024 像素图层以及 32、128 像素 PNG 的四角 alpha 均为 0。Tauri 和 Electron 的 macOS 打包入口统一使用 `clients/lingora-desktop/src-tauri/icons/icon.icns`。

原方形源图保留在 `clients/lingora-desktop/src-tauri/icons/archive/icon-square-source.png`。没有覆盖 `/Applications/Lingora.app` 已安装版本，也没有验证系统 Dock 图标缓存更新后的外观。

## 本轮修复

- 无云端密钥的原生客户端可默认使用 macOS 系统语音；工作台新增系统语音提供商入口，避免本地音色被云端过滤条件隐藏。
- 克隆页面直接显示未配置服务或缺少样本传输地址的原因，并禁用无法成功的提交。
- 克隆失败保留录音，允许重试；成功后提供“去声音库试听与使用”入口。
- 演示内容插入对话时关闭设置遮挡层。
- 修复 320 像素宽度下实时翻译语言选择区的溢出。
- AutoSubs 尚未同意模型下载时禁用提交。
- 隐藏尚未开放的数字人入口。
- 更新失效的测试入口、文案与夹具；全工作区回归显式开启可选转写、翻译、歌唱界面，不修改用户的插件偏好。

## 验证结果与证据

浏览器集成测试首轮执行 77 个场景，58 通过、19 失败。修复后按失败场景定向复测，最终 77 个不同场景的最新结果全部通过。**这是首轮加定向复测的汇总，并非修复后再执行一次完整套件的结果。**

- 克隆生命周期专项：10/10，包括样本传输阻断、失败保留样本、成功后进入声音库，以及音色操作异常恢复。
- 克隆服务、提供商、录音和标签相关单元测试：47/47。
- 生产构建、修改文件 ESLint、`git diff --check` 通过；构建存在非阻断的体积提示。
- 最后声音库异常恢复用例确认：保存后进入新对话，返回声音库可以看到刷新失败提示；删除已成功但刷新失败时，不重复提交删除。

证据位于本地 `output/qa/2026-10-11/`：

- [逐项结果与对应日志](../../output/qa/2026-10-11/integration-results.json)
- [克隆传输配置缺失界面](../../output/qa/2026-10-11/clone-transport-blocked.png)
- [克隆成功及声音库入口](../../output/qa/2026-10-11/clone-saved.png)
- [声音库](../../output/qa/2026-10-11/clone-gallery.png)
- [真实本地系统语音样例](../../output/qa/2026-10-11/local-speech-demo.wav)：PCM 16-bit、单声道、24 kHz、8.33 秒；由 macOS 系统语音合成，**不是克隆音色**。

集成测试使用隔离的接口夹具，以上克隆成功截图证明界面链路，不证明真实模型推理成功。

## 未完成的真实能力验收

1. 桌面控制通道报 `Sky Computer Use native pipe startup failed`，无法操作原生窗口逐屏点击。因此本轮完成的是原生进程启动、服务检查和浏览器自动化回归，不能宣称原生窗口人工验收完成。
2. 真实 Gateway 检查显示通义克隆需要公网样本地址，当前缺少 `VOICE_SAMPLE_PUBLIC_BASE_URL`。使用合成静音 WAV 验证返回 HTTP 400、`sample_public_url_required`，没有创建新音色或上传至云端。
3. 本地克隆模型尚未安装；最小候选 `qwen3-tts-base-0.6b-q8` 约 2 GB。尚未下载，也未测量克隆音质、相似度、时延或连续对话表现。
4. 已询问本轮采用本地模型、补齐云端传输配置还是只完成界面验收，尚未收到选择。下一步需确定真实克隆路径，再用已授权的人声样本完成录入、生成、试听、设为对话音色和多轮对话实测。

本轮未提交或推送代码，保留工作区既有改动。
