# 上游更新评估 · 2026-09-08

## 已执行与范围

已执行 `git fetch upstream --prune`，upstream/main 从 `76c4991` 更新到 `d96d095`。
当前分支 `fengge-cascade`，HEAD `bf9bc4f`。上游新增 42 个提交（含合并提交），381 个文件变化。
HEAD 与上游分别有 130 / 42 个独有提交；git cherry 未发现上游非合并提交已被等价移植。
本次仅更新远端引用和完成源码评估，未合并、未覆盖本地修改，未宣称新功能已进入客户端。

## 值得引入的能力

| 优先级 | 能力与来源 | 对聆界的价值 | 接入边界 |
| --- | --- | --- | --- |
| P1 | MiniCPM-o 4.5 Realtime，#344 | 新增真正面向官方音频全双工协议的 Provider；可连接本地或云端推理服务 | 与 MiniCPM5-2B 文本模型分开；模型及服务需另行部署；当前协议无结构化工具调用、输入转写、主动播报、记忆写入，不能默认替换级联助手 |
| P1 | VoiceMem 正式 MemoryProvider，#331/#332/#338 | 用户偏好、长期事实、显式读写删除、会话后自动整理、语义召回；可选原生音频输入 | 我们已有 TurnContextRetriever 仅做当前轮检索。应统一持久化入口，复用检索桥，避免两条链重复学习；Python/模型依赖单独配置 |
| P1 | 统一能力协商与实时视觉，#354/#355 | 模型实际支持时展示摄像头，Qwen Omni / MiniCPM-o 视频端点支持实时画面上下文 | GCP 5.8；WebUI 有采集链路，上游 Desktop/TUI 不采集。聆界 Tauri 仍需权限、生命周期和 WebView 实测；不能照搬就声称可用 |
| P2 | 周期提醒，#349 | 每天、每周、工作日提醒与时区处理，复用现有任务页 | 沿用现有提醒工具和卡片；不新建重复功能 Tab；检查恢复、取消和播报行为 |
| P2 | LightRAG KnowledgeProvider，#339/#340 | 文档语义/图谱检索，适合整书资料、人物背景、术语查询 | 复用资料库入口；用户独立部署 LLM/Embedding/LightRAG；它不负责有声书分章和合成 |
| P2 | 私有远程访问与移动端，#322–#328/#335/#342/#343/#356 | 手机连接电脑 Gateway，统一邀请、独立可撤销设备凭据、多端接管 | 最新状态只保留私有 Tailnet；电脑 Gateway 托管 tsnet，手机需 Tailscale。iOS/Android 仅开发构建，非已上架应用 |
| P3 | MiniMax Code ACP，#309 | 语音委派给 MiniMax 编程 Agent | 这是后台编程工具，不是 MiniMax Speech 音频升级；固定 @minimax-ai/code@0.3.7，认证用户自行配置 |

## UI 与可靠性修复值得同步

实时视觉包括重连保留开关、浮层位置和停止/切换时清空待发送图像，需作为同一组接入，不能只摘最初功能提交。
模型输入模态与 Gateway 真实配置成为客户端显示依据，符合我们“能力、接入、配置、就绪分开”的模型目录设计。
移动端保存稳定客户端身份、远程接管使用 owner 与 generation 防止旧连接继续操作。

## 合并评估

执行 `git merge-tree --write-tree HEAD upstream/main`，仅在 Git 对象库进行三方预演，没有修改工作区或暂存区。
预演发现 19 个冲突文件，涉及 Gateway 应用、配置、安全、Realtime Runtime、Provider 注册、共享协议和 WebUI。
它只评估已提交 HEAD，不包含本轮尚未提交的 UI、环境打包和模型目录修改；实际整合还必须保留这些改动。

建议按依赖整合：先统一 Gateway/Provider 能力契约与本地 Cascade 扩展，再接 MiniCPM-o；随后整合 VoiceMem；实时视觉连同全部修复一起引入；提醒、LightRAG 和远程接入分批验收。
保持当前工作室与模型/配置入口，不因新增 Provider 再创建“本机语音”等重复页面。

验收需覆盖：旧 Gateway 降级、级联工具与中断、MiniCPM-o 不支持能力隐藏、记忆去重、摄像头停用和重连、窄屏布局、无凭据首次启动、Tauri 打包资源。
本次是源码审阅与合并预演，未运行上游新功能的端到端测试。

## 固定版本证据

以下均按本次拉取的 d96d095 版本核对：

- [MiniCPM-o 协议与限制](https://github.com/QwenAudio/qwen-audio-agent/blob/d96d095/docs/voice-frontends/minicpm-o.zh.md)
- [VoiceMem 接入与去重](https://github.com/QwenAudio/qwen-audio-agent/blob/d96d095/docs/scenarios/voicemem.zh.md)
- [Qwen Omni 实时视觉](https://github.com/QwenAudio/qwen-audio-agent/blob/d96d095/docs/voice-frontends/qwen-omni-realtime.zh.md)
- [LightRAG](https://github.com/QwenAudio/qwen-audio-agent/blob/d96d095/docs/scenarios/lightrag.zh.md)
- [移动端与邀请](https://github.com/QwenAudio/qwen-audio-agent/blob/d96d095/docs/getting-started/mobile.zh.md)
- 周期提醒：server/src/task/recurrence.mjs；MiniMax Code：shared/backend-catalog.mjs。
