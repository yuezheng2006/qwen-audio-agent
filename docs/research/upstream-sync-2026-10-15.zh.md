# 上游主分支同步 — 2026-10-15

- 当前开发分支：`fengge-cascade`。
- 来源：`upstream`，即 `https://github.com/QwenAudio/qwen-audio-agent.git` 的 `main`。
- 上游由 `6aa4a6fb` 更新至 `7016842a`，新增 8 个提交。
- 合并提交：`ececd850`；已验证 `upstream/main` 是当前 HEAD 的祖先。
- 未推送远程，保留本地未提交工作。

## 合并内容

任务追加指令与续接、默认串行调度、ACP 协调会话生命周期、调用方管理连接的超时恢复、附件并发读取、敏感内容记忆门禁测试、Windows npx 路径修复，以及构建依赖审计修复。

冲突处理中保留本地资源选择、会话 ID、语音能力上下文、通知策略和听写/本地模型工作。任务取消通知同时保留 executionVersion 防护；独立 TaskManager 的默认并发也改为 1/1，与上游一致，环境变量可显式覆盖。

依赖保留本地 Transformers 等扩展，接纳上游 SDK 与 override 更新；补回锁文件合并遗漏的 `detect-node-es@1.1.0`。已执行不运行生命周期脚本的 npm 安装。附件 GUI 回归补上进入本地“对话”页面的步骤。

## 本地工作保护

- 合并前分支恢复点：`backup/pre-upstream-sync-20261015`，指向 `4f52ef74`。
- 合并前已跟踪文件及暂存状态：stash `f4d29ca2bc7b89f503b14271a2772140e24ced18`，保留未删除。
- 原有 401 个未跟踪文件均仍存在；未将其一并提交。
- 142 个不与上游重叠的路径恢复原暂存状态。
- 以下 10 个原已暂存路径与上游重叠，合并结果保留在工作区、不暂存：`.env.example`、`package-lock.json`、`package.json`、`server/src/backend/adapters/a2a/backend-adapter.mjs`、`server/src/core/config.mjs`、`server/src/frontend/frontend-tools.mjs`、`server/src/task/task-manager.mjs`、`server/src/task/task-state.mjs`、`server/test/realtime-provider.test.mjs`、`test/gateway-client-sdk.test.mjs`。原始暂存内容仍可从上述 stash 的第二父提交读取。

## 验证

- 任务/ACP/前台上下文/模型配置回归：231 项通过。
- 连接恢复、协议、构建依赖、工具调用、敏感内容门禁及本轮听写/运行时回归：236 项通过、4 项条件测试跳过。
- Web 生产构建通过。
- `node scripts/test/browser-webui-smoke.mjs --upstream` 通过：附件读取竞争、输入法确认、发送失败后草稿重试、输出设备切换。
- 无未解决冲突；暂存区和工作区 diff 空白检查通过。

这些结果针对最终含本地开发改动的工作区；不是未修改上游的独立发布验证，也没有重新制作桌面安装包。
