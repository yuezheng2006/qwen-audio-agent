# yovoice / VoiceStudio 最新对标与投入顺序

核对日期：2026-10-15。此次是上游发布记录、主线文档与本仓实现对照，没有运行上游应用，也没有同条件音频质量胜负结论。

## 版本与证据

- yovoice 主线：`6c1f024e56d59413fee2a89a7922dffe616d25c2`，2026-10-15。最新公开 Release 为 [v0.2.0](https://github.com/leemysw/yovoice/releases/tag/v0.2.0)，10 月 12 日发布。其音乐、多版本、编曲、MIDI、SoundFont 和 audio.cpp v0.9.1 已列在发布说明；SQLite、备份恢复、引用登记、风格检查器等列在 [Unreleased](https://github.com/leemysw/yovoice/blob/6c1f024e56d59413fee2a89a7922dffe616d25c2/CHANGELOG.md)，不能混称已发布。
- VoiceStudio 主线：`6f0ed2ebeaf620bcea8a293cd210bba920b73622`，2026-10-14 UTC。主线 [CHANGELOG](https://github.com/debpalash/VoiceStudio/blob/6f0ed2ebeaf620bcea8a293cd210bba920b73622/CHANGELOG.md) 已记录 0.5.7（10 月 13 日）；但本次 GitHub Releases API latest 与列表返回的最新发布仍是 [v0.5.6](https://github.com/debpalash/VoiceStudio/releases/tag/v0.5.6)。下文把 0.5.7 当主线记录，不推断安装包已公开发布。
- VoiceStudio 0.5.7 主线重点：复用已装 ASR 处理克隆参考、CPU 安装、慢后端恢复、真实 GPU/CPU 状态、Ask VoiceStudio Agent、可恢复制作步骤、设计音色 MCP。旧报告的 Tauri 架构描述已过时：上游记录当前维护 Electron，远程 worker/GPU 共享已移出 OSS。

## 当前主要差距与验收标准

| 优先级 | 工作 | 当前证据与差距 | 完成标准 |
| --- | --- | --- | --- |
| P0 | 设置与模型入口统一 | 模型页→设置固定 keys；返回只关闭设置而不恢复来源。搜索缺 Fish/Mureka/ACE-Step；本地模型和参考清单不参与服务目录搜索 | 设置按用途直达、返回原页；服务/模型/下载都能搜索并跳到实际操作 |
| P0 | 作品与生成版本 | 音乐只有一份 localStorage 草稿；后端 jobs/assets 为内存 Map，页面只保留当前和上次结果 | 命名项目、每次生成不可变版本、参数与素材快照、比较/复用/导出；重启后仍能读取结果 |
| P0 | 克隆与设计统一入口 | 云端克隆/设计与模型管理里的本地试听分开；参考原文仍需人工提供 | 同页选本地/云端；录音→自动参考转写→可编辑校对→试听→保存；不支持的参数明确禁用 |
| P0 | 质量验收成为产品能力 | 已有本地 Qwen Base 中英短句、连续生成、电平管理实测；未证明主观相似度或所有模型质量 | 固定同样本测试集，记录内容错漏、音色盲评、首音/总时延、峰值内存、长文稳定性与失败率；支持 A/B 试听 |
| P1 | 音乐本地运行闭环 | 已有 MiniMax/Mureka/ACE HTTP；38 变体清单中 21 已接本地运行时，17 仍待接；管理内核 v0.7.4 | 先完成 ACE-Step 下载、校验、加载、生成、取消和卸载；再 YuE2；升级引擎必须回归原 21 模型的请求兼容性 |
| P1 | 持久任务与失败块恢复 | 转录/配音已做重启后结果恢复与中断标记，但不等于断点续做；歌曲任务尚未持久化 | 长文本按块持久化；重启复用成功块，只重试失败块；远端任务保存 ID，禁止重复付费提交 |
| P1 | 任务内模型准备 | 有下载、校验与就绪状态，但用户仍需跨设置和模型页找问题 | 业务页显示缺模型/缺运行时/缺服务/内存不足，直达修复并返回；显示实际硬件后端和降级原因 |
| P1 | API / Agent 与 GUI 一致 | 已有 /api/speech 与 CLI；设计、音乐、项目版本尚无同等完整统一接口 | 相同任务 ID/资产/取消/权限规则；先打通语音生成、克隆、设计、查询任务和下载，再扩音乐 |
| P2 | 编曲与高级制作 | 无 MIDI/Score 编辑与 SoundFont 渲染闭环；配音高级韵律控制仍需专项对照 | 在项目与任务底座稳定后做 MIDI 导入、分轨渲染、混音、导出；不是先做一个空页面 |

## 界面取长

1. yovoice：正文与参数检查器分离、窄屏折叠侧栏、版本与统一播放器；我们应把主生成操作保持在稳定位置，降低多行风格输入和提示对歌词空间的占用。
2. VoiceStudio：模型能力决定控件，按 Fast/Balanced/Quality 等用户目的提供预设，显示真正的运行设备和不可用原因；避免目录、配置和实测状态相互冒充。
3. 全局设置集中管理账号与连接；模型中心管理安装与运行；创作页仅保留当前任务选项与直达入口。避免把三个页面都做成模型大全。

## 模型接入顺序建议

ACE-Step（补齐用户明确要的本地音乐）→ Kokoro（无参考录音的轻量默认体验）→ Breeze（增加可控设计/克隆）→ YuE2（较重音乐路线）→ SoundFont（依赖编曲工作区）。此为产品投入建议，不是上游性能排名。模型授权、平台资源与内存需求应分别验证，不能从文件大小推算可运行内存。

## 本仓复核位置

- `web/src/App.jsx`：settings 进入/返回与 keys 固定落点。
- `web/src/settings-catalog.js`：设置关键词索引。
- `web/src/ModelCataloguePanel.jsx` / `LocalModelPanel.jsx` / `ModelCoverage.jsx`：三块模型清单和搜索边界。
- `web/src/SingingPanel.jsx`：单草稿 localStorage、当前/上次结果。
- `server/src/singing/routes.mjs`：内存任务与资产 Map。
- `server/src/media/media-job-store.mjs`：已有媒体结果恢复底座。
- `server/src/voice/local-runtime/request-builders.mjs`：不同模型的参考原文要求。
- `shared/local-models/runtime-catalog.mjs`：v0.7.4 固定内核。
- `docs/capability-coverage.md`：真实音频案例及质量验证限制。

建议第一批交付：设置入口修复 + 统一模型搜索 + 项目/版本持久化 + 本地克隆入口贯通。第二批再交付 ACE-Step 本地音乐与失败块恢复。完成标准以可复现任务为准，不以目录条目数为准。
