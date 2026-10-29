# 客户端浏览器集成测试

从仓库根目录运行：

```sh
npm ci
LINGORA_QA_ALL_SURFACES=1 node --test --test-concurrency=1 web/integration/*.test.mjs
```

依赖根目录锁定的 Playwright。macOS 默认使用已安装的 Chrome；其他平台默认使用 Playwright Chromium（先运行 `npx playwright install chromium`）。可以通过 `PLAYWRIGHT_EXECUTABLE_PATH` 指定浏览器二进制，或通过 `PLAYWRIGHT_CHANNEL` 选择浏览器通道。

每条测试启动独立的 Vite 随机端口和浏览器实例，结束时关闭。Vite 不配置 Gateway 代理，所有 `/api/` 请求均被测试拦截，未设置的接口默认返回 503；外部 HTTP 和 WebSocket 被阻断。Tauri IPC 通过明确的模拟命令执行。这些测试不访问用户的 3101 服务、不修改本机配置、不调用云模型。

设置 `LINGORA_QA_ALL_SURFACES=1` 会在隔离测试浏览器中启用转录、翻译和歌曲入口，不改动用户客户端设置。`npm run test:lingora:integration` 也会启用这些入口。省略该变量可验证默认精简侧栏。

测试覆盖：

- LiveAvatar：网关仍可协商 `avatar.output`，对话条默认不展示数字人入口（产品未验收前不暴露）。

- 对话音频控制条的全部连接状态、重连、真实采样波形/空闲静止，以及短高窄屏下输入框不覆盖内容或会话信息。可用 `LINGORA_BROWSER_ARTIFACTS=/tmp/lingora-qa` 导出六种尺寸截图。
- 样本中心13场景、12项独立文字/媒体下载与完整ZIP、音视频解码元数据、4种宽度及键盘焦点；示例只填入草稿/追加文稿且没有API写操作。
- 默认对话首页的双 Agent 独立状态、四个示例只填草稿、不清附件、能力入口与记忆按需查看/修改/忘记及失败重试。
- 从默认首页进入声音工作室，九个入口在六种宽度下的 54 个布局组合、键盘切页、文稿和故事状态保留。
- 模型类别、场景交集、部署变体、硬件限制和参数不确定性展示。
- 本机无密钥语音流程、配置保存后不回显密钥、启动失败重试、HTTP/网络冷启动恢复。
- 声音设计审核状态与工作台、声音库之间的关联。
- 转录上传、轮询、锁定、TXT/SRT 文件名与实际内容、失败恢复。
- 读物导入、章节播放完成写入，以及离页后的迟到响应取消。
- 配音引擎与音色兼容性、草稿音色过滤。

能力映射见 `docs/research/testing/ui-map.json`；九个工作室入口的证据和覆盖边界见 `ui-studio-evidence.json`。克隆覆盖布局、录音离页释放、空文件拒绝、WAV 解码、样本传输前置提示、失败保留样本与重试、保存后进入声音库；克隆提交使用隔离响应，完整克隆协议应结合服务集成测试；这些浏览器测试不能代替真实模型效果、麦克风硬件和桌面进程的端到端验证。
