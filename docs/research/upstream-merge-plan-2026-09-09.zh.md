# upstream 合并评估（2026-09-09）

当前 upstream：`QwenAudio/qwen-audio-agent`，`upstream/main` 为 `59cf305f`。

## 已移植

- `42b63b9e`：跨进程记忆清单共享锁修复。已保留聆界现有记忆模型，并补上初始化、刷新阶段的文件事务锁。
- `99e89d63`：会话日志序号间隔兼容。已保留聆界的日志脱敏能力，只移植单调递增序号校验和追加序号计算。

对应测试已通过：文件事务锁与前台记忆 11/11，会话日志 6/6，Origin 安全 5/5。

## 可继续适配的后端能力

| upstream 能力 | 结论 | 原因 |
| --- | --- | --- |
| VoiceMem connector（`9a20c97d`、`73538f77`） | 适配合并 | upstream 是可替换记忆提供方；聆界已有 VoiceMem 目录和语音记忆桥，需要对齐接口后补充配置与集成测试，不直接覆盖现有 memory runtime。 |
| MiniCPM-o 实时提供方（`2f650004`） | 适配合并 | 主要是服务端 provider/protocol 和能力目录，但依赖 upstream 的实时协议字段；需按聆界 registry 接口重写，不能直接 cherry-pick。 |
| 会话序号修复（`99e89d63`） | 已完成 | 与 UI 无关，已保留聆界扩展逻辑。 |
| Origin 校验（`a3a66c1f`） | 局部吸收 | upstream 收紧了 `null` Origin；桌面 Tauri 回环请求需要保留 literal `null`，因此不能整提交合并。 |
| 运行时诊断与恢复（`0fbc0ca3`） | 评估后适配 | 诊断模块可移植，但 upstream 的 tailnet/access 结构已重构，需要映射到聆界现有 Gateway diagnostics。 |
| 实时视觉输入（`01467d58`、`42ec35f2`） | 暂缓 | 协议、provider session、前端传输同时变化，属于跨层能力，不是单个后端文件可安全移植。 |
| 统一 Gateway 连接/设备码/任务权限 | 暂缓 | 会改变桌面端连接协议和权限模型，直接合并会覆盖聆界客户端架构。 |

## 合并原则

非 UI 不等于可直接合并。凡是修改共享协议、Gateway 握手、session transport 或 provider registry 的提交，都需要按聆界现有接口做适配；纯粹的并发、安全校验和数据恢复修复可以逐项移植并立即回归测试。

独立 worktree `clients/../qwen-audio-agent-upstream-gui` 已固定在 `upstream/main`，用于对照和后续适配，不承载聆界本地改动。
