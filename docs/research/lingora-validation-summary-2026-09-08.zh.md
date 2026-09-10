# 聆界分任务验收汇总 · 2026-09-08

## 范围与结论

按用户要求拆为核心语音、工作室 UI、桌面环境三个独立子任务，主任务负责媒体流程、跨任务复核及最终构建。
本轮修复和验证的是当前分支核心能力，不是已合并上游。upstream/main 已 fetch 到 d96d095，尚未 merge。

## 最终自动测试

| 范围 | 命令/方法 | 结果 |
| --- | --- | --- |
| 根协议与运行契约 | node --test test/*.test.mjs | 111 通过，1 跳过 |
| Server 全套 | npm run test --workspace server | 1400 通过，0 失败/跳过 |
| Web 全套 | npm run test --workspace web | 144 通过，0 失败/跳过 |
| CLI | npm run test --workspace @qwen-audio-agent/cli | 142 通过 |
| TUI | npm run test --workspace tui | 56 通过 |
| 上游 Electron 客户端 | npm run test --workspace desktop | 217 通过（不同于聆界 Tauri） |
| 聆界 Rust | cargo test --manifest-path clients/lingora-desktop/src-tauri/Cargo.toml | 2 通过 |
| 全仓静态检查 | npm run lint；git diff --check | 通过 |
| UI | 9 个 Tab × 320/390/640/768/980/1280px | 54 个组合通过 |

共 2072 项自动测试通过；跳过的 1 项是显式开关启用的 npm 消费者联网安装测试，本轮没有启用。各子任务局部复跑属于这些测试的子集，不重复计数。
浏览器独立流程覆盖草稿保持、键盘导航、模型筛选、声音设计审核及跳转、书籍导入/章节播放与下载、转录及 TXT/SRT 导出、视频配音失败恢复、原生首次启动模拟、本地 Agent 断开与恢复。
原始日志位于 /tmp/lingora-*-final.log 和 /tmp/lingora-*-regression-20260908.log；浏览器脚本与截图在 /tmp/lingora-layout-check/。

## 核心修复

- 恢复人设、知识检索上下文；保持安全角色边界。
- 客服连接恢复 workspace/token 传递、认证、owner 隔离和工具白名单，真实本地 WebSocket 测试覆盖拒绝与隔离。
- 测试装配显式禁用真实后台，避免单元测试意外启动本机 Agent；修复旧权限引用断言和 cwd 敏感 fixture。
- 配置写入按 dotenv 解析规则无损往返；中文系统朗读就绪检测要求安装 zh_CN 音色。
- 本地 Agent 状态读取真实 Gateway health，断开清除旧状态；当前 Claude Code 报告 READY，但未执行真实 Agent 任务。
- 声音设计使用官方支持的 CosyVoice v3.5-plus：创建、统一声音库存储、审核状态、试听和工作台使用。未审核设计在试听/长文/故事/媒体合成入口被拒绝。
- 有声读物接回既有书架/导入/章节播放；完成播放才记录完成；本次章节音频可下载，换章清除旧链接。
- 独立转录在 ASR 后结束，不运行翻译或 TTS；TXT/SRT 导出不伪造逐句时间戳。
- WAV 解析遍历 RIFF chunk，支持 FFmpeg 的 LIST 等元数据；系统 TTS 的 PCM 按二进制读取。
- 每个媒体任务使用独立输出目录；合成选项不能覆盖 owner/输出目录/内容；音色与供应商匹配；系统中文配音无需云音色 profile，动态发现系统音色名。
- ESLint 排除生成的 Tauri target/runtime，仍检查所有生产源码；修复实际源码 lint 问题。

## 界面与能力边界

九个入口：工作台、声音库、声音设计、声音克隆、故事、有声读物、音频转录（支持视频输入）、视频配音、模型与配置。
模型库保留模型/服务/流程分类、能力与场景检索、来源和限制；收录不代表已安装、已配置或已实测。
本地 Agent 复用既有对话/任务机制，不增加第二套执行器。

尚未完成的真实环境验收：云端设计/克隆/转录/合成、神经模型推理效果、实际本地 Agent 工具任务、另一台干净 Mac、正式签名公证、Windows/Linux。
有声读物当前是导入、书架、章节朗读和章节音频下载；整书角色编排、封面、M4B 章节封装、整书断点续制尚未实现，不能以当前阅读组件替代这些能力的完成声明。

## 分项证据

- [核心语音](validation-voice-2026-09-08.zh.md)
- [UI](validation-ui-2026-09-08.zh.md)
- [桌面与本地 Agent](validation-desktop-2026-09-08.zh.md)
- [声音设计及官方接口来源](voice-design-integration-2026-09-08.zh.md)
- [上游差异与整合次序](upstream-review-2026-09-08.zh.md)

## 原生启动补充验收

首次原生启动暴露同步联网补技能阻塞：Gateway 在监听端口前 spawnSync(npx)，单个来源可等待十分钟。桌面现显式设置 QWEN_AUDIO_AGENT_DESKTOP=1，启动只检查本地技能，不自动联网补装；CLI 与显式补装保留。新增启动回归通过，最终 Server 数更新为 1400。

实际启动修复后的打包 Gateway 已在 127.0.0.1:3101 监听，health.ok=true，realtimeProvider=cascade。通过原生界面可打开九个工作区，声音设计页成功读取新服务能力，工作台成功读取既有声音库。

又修复 Tauri 冷启动首次 HTTP 失败后不轮询（之前仅 Electron 轮询）。现在服务恢复后自动刷新页头、模型目录和本地 Agent；不重置配置草稿。独立浏览器测试覆盖 HTTP503、连接拒绝、启动RPC返回失败/抛异常、重试成功和自动恢复。

最终 cargo tauri build --debug --bundles app 成功，输出 clients/lingora-desktop/src-tauri/target/debug/bundle/macos/Lingora.app。本机中文语音按钮已在原生端触发，但当次后续窗口不可被 CUA 定位，未把该次点击计为完整 IPC 合成通过；此前直接系统命令生成 WAV 和包内 ffprobe 的验证仍有效。
