# upstream 同步记录（2026-10-21）

当前分支：`fengge-cascade`。上游：`QwenAudio/qwen-audio-agent`，`upstream/main` 的 `34f61be4`。相对上次合并 `86cae1cc`（当时对齐 `a6c53d12`）落后 2 个提交，现已 merge。behind=0，ahead=220。未推送。

## 合入的提交

- `e6788d9d`：待批准权限的回退只决断一次，避免 `response.create` 发不出去（#565）。
- `34f61be4`：统一 Realtime 的 provider/model 配置，默认 Qwen Audio 3.1 Realtime Plus（#574）。模型目录拆到 `shared/realtime-models/`，3.1 默认音色是 `longanqian_v3.1`，3.0 Plus / Flash 仍用 `longanqian`。

## 合并取舍

- 默认模型保持 3.1 Plus。文档同时保留 3.0 Plus 与 Flash 仍可选。
- 统一连接字段（`QWEN_AUDIO_REALTIME_API_KEY` / `URL` / `VOICE`）按上游接入。Cascade 仍是本地前台：配置加载时沿用 DashScope 的连接槽，环境变量里的 provider 名不改写成 dashscope。
- 裸 LLM 后台、提醒只播一次、协调器路由、知识库重新导入、客户端输入状态、播报窗口都还在。`package.json` 的 Vite 仍是上游审计后的 `6.4.4`；工作区里的 lockfile 未重算。
- 上游数字人示例只有演示视频，没有可运行的 WebRTC 下行。本地 `?digitalHuman=mock` 频谱舞台是额外开关，默认关闭，没有把撤回的下行加回去。

## 本地数据保留

合并前的未提交工作已恢复。冲突只剩 `server/src/core/config.mjs` 的 import，保留了 Cascade 所需的 Realtime 连接导入。备份仍在 `stash@{0}`（`sync-upstream autostash`），未删除。

合并提交：`9f5e401a`。未把工作区 WIP 另提成功能提交。

## 已验证

聚焦测试 224 通过、0 失败：Realtime 目录与环境、统一配置、自定义模型、服务端 config、provider behavior、嵌入式 Gateway、桌面设置与表单、数字人 mock 开关。未跑完整套件。
