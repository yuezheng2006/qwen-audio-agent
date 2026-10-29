# AudioSmith、yovoice 与 Orangebot Launch 参考对比

调研日期：2026-10-15。用户指定 **AudioSmith、yovoice 为重点参考**，Orangebot Launch 为补充参考。AudioSmith 按检索到的 `Xingfu-Yi/AudioSmith` 理解。

本轮读取三个仓库 main 分支的目录、文档和选定源码，未运行上游应用或推理基准；下列链接指向可变 main，不是固定提交快照。yovoice 已有 [10 月 13 日固定版本基线](reference-sync-2026-10-13.zh.md)，本轮不声称完成了相对该基线的提交差异审计。当前工作区检索返回了无关项目片段，因此本地判断改用明确路径的源码核对。

## 参考分工

| 项目 | 定位与已核对技术路线 | 对聆界的参考优先级 |
| --- | --- | --- |
| [AudioSmith](https://github.com/Xingfu-Yi/AudioSmith) | Swift/AppKit/SwiftUI，MLXAudio Swift + Qwen3-ASR，本地全局听写 | **重点：听写体验、自然停顿分段、短语音与接缝处理、领域词汇快照、目标应用回填** |
| [yovoice](https://github.com/leemysw/yovoice) | 原生桌面宿主 + Web UI + Go 服务 + audio.cpp，声音与音乐创作 | **重点：作品与生成版本、角色与素材、模型兼容、推理进程生命周期、工程导出** |
| [Orangebot Launch](https://github.com/LichAmnesia/orangebot-launch) | Rust、Tauri 2、Leptos；本地/云端提供商；听写与会议转写 | 补充：全局快捷入口、显式会话状态机、目标变更后的结果卡、本地服务监管 |

三者承担不同职责。建议在现有实时对话、Agent 编排和创作能力上按模块吸收，不据此整体更换技术栈。

## AudioSmith：优先研究听写收尾质量

源码：[QwenStreamingEngine.swift](https://github.com/Xingfu-Yi/AudioSmith/blob/main/AudioSmith/ASR/QwenStreamingEngine.swift)、[DomainSkill.swift](https://github.com/Xingfu-Yi/AudioSmith/blob/main/AudioSmith/Skills/DomainSkill.swift)、[TextInserter.swift](https://github.com/Xingfu-Yi/AudioSmith/blob/main/AudioSmith/System/TextInserter.swift)。

- 自然停顿分段，录音时串行识别已完成语段，松键后处理剩余尾段。30 秒是连续讲话的安全上限，不是固定切段周期。
- 自然停顿与有人声重叠采用不同拼接逻辑；弱接缝可局部重解码，避免重跑整段长录音。
- 短尾段按真实长度处理；只在模型最短输入要求下补静音，空结果仅有限重试。值得用短词、数字、中英混说和连续长句回归验证。
- 每次开始时冻结所选术语数据；最多 40 个术语与读法压缩到 1,000 字符以内作为 ASR 上下文。自由 Markdown 不发送给模型，也不执行 Skill 中的工具或代码。
- 保存目标应用；回填前检查目标有效性与输入安全性。不能粘贴时保留剪贴板结果。取消和迟到结果通过请求身份隔离。

**与我们的实际差异：** `server/src/media/local-dictation.mjs` 已有 Omni/MLX Whisper 路由、ASR 术语提示、确定性术语纠正、可选润色及取消信号，不能把“词汇提示”列成尚未实现。该入口当前接收完整音频、转换后识别，限制 120 秒；应重点评估录音期间分段推理、尾段收尾与接缝恢复，而不是再加一套词典入口。

AudioSmith 不用第二个文本模型；我们已有 `raw / terms / polish` 三种模式。建议保留显式选择，优化默认听写路径，并分别统计 ASR 和润色延迟。

边界：上游是开发者预览，README 明确尚未完成完整长会话、准确率和发布门禁；24GB 设备要求与 5GB 内存门禁属于其具体实现，不能直接变成我们的支持承诺。[上游架构与限制](https://github.com/Xingfu-Yi/AudioSmith/blob/main/docs/ARCHITECTURE.md)

## yovoice：重点参考创作对象和运行时边界

源码与文档：[开发架构](https://github.com/leemysw/yovoice/blob/main/docs/development_zh.md)、[引擎进程](https://github.com/leemysw/yovoice/blob/main/internal/engine/engine.go)、[模型目录](https://github.com/leemysw/yovoice/blob/main/internal/catalog/catalog.go)、[编曲](https://github.com/leemysw/yovoice/blob/main/docs/score_zh.md)。

- 作品、素材、角色和生成版本组织创作流程。README 描述 Takes 对比和时间轴编辑；本轮核对了文档，尚未逐项运行 UI 验证。
- 传输层调用 Workbench，应用层管理作品与运行时，基础层负责推理、下载和存储。短编辑事务加锁，耗时下载、转码与推理不占用编辑锁。
- 应用最低引擎版本、推荐引擎版本和模型最低版本分别表达，避免把可选升级变成全局强制升级。
- `engine.go` 将推理串行化，启动时等待健康检查，管理子进程退出和遗留进程回收；可对照我们的取消、切模型、异常退出恢复验证。
- “编曲”是结构化乐谱/MIDI 经 SF2 渲染；“音乐生成”是模型推理，两者的数据和验收标准应分别表达。

**本地已有基础：** `shared/local-models/runtime-compatibility.mjs` 已实现稳定版本解析、模型与引擎最低要求合并及未知版本拒绝；已有 `server/src/local-models/`、`server/src/voice/studio/`、`server/src/media/media-job*.mjs`。后续应核对这些能力是否贯穿提交、执行、恢复和 UI，而不能只根据文件存在认定全流程完成，也不应重复建立运行时管理层。

建议优先梳理“作品 → 素材/角色 → 生成版本 → 试听选择 → 导出”的对象关系，再决定界面调整。音乐、MIDI 和多轨能力按实际需求扩展，不把上游模型列表直接当作我们的可用能力。

## Orangebot：补充桌面任务交付机制

源码：[state.rs](https://github.com/LichAmnesia/orangebot-launch/blob/main/crates/ob-type/src/state.rs)、[pipeline.rs](https://github.com/LichAmnesia/orangebot-launch/blob/main/apps/desktop/src/pipeline.rs)、[supervisor.rs](https://github.com/LichAmnesia/orangebot-launch/blob/main/crates/ob-runtime/src/supervisor.rs)。

- 会话拆为准备、录音、收尾、识别、变换、目标验证、插入、结果卡和取消等阶段；协调器有 generation，用于拒绝过期操作。
- 插入前验证目标；目标变化或交付失败时走结果卡，避免把“生成成功”与“已送到输入框”混为一个状态。
- 服务监管区分端口占用、启动失败、提前退出和健康检查超时，失败时附带日志尾部，便于给出可行动的诊断。
- README 将 TTS、OCR、文件问答列为后续方向，不应算作已完成能力。

其 README 标注 pre-alpha，许可写的是 “Apache-2.0 (planned)”，本次完整树未见 LICENSE 文件。因此本轮仅作为设计参考；复制实现前需核实正式授权。AudioSmith 的代码为 MIT，yovoice 的代码为 Apache-2.0，模型和附带资源另有条款。

## 建议落地顺序与验收

| 顺序 | 改进范围 | 验收重点 |
| --- | --- | --- |
| P0 | AudioSmith：听写分段与尾段收尾 | 短词不丢、长句不重复；区分松键到出字延迟与总识别耗时；取消后不写入旧结果 |
| P0 | yovoice：任务级运行时就绪与进程恢复 | 模型最低版本、实际后端、健康检查一致；切模型与取消后资源释放；失败任务可恢复 |
| P1 | AudioSmith + Orangebot：全局交付体验 | 全屏、多屏、焦点切换、目标应用退出、无法回填时的结果保留 |
| P1 | yovoice：作品和生成版本 | 同一稿件多个版本可对比；素材/角色引用明确；重启后恢复；导出对应所选版本 |
| P2 | Orangebot：听写、翻译、改写快捷入口 | 每个动作有独立输入输出语义，能复用当前能力，不重复建设模型和设置页 |

这是对比与实施建议，不是功能实现完成报告。本轮只新增研究文档；未改运行逻辑、未下载模型，也未执行上游应用测试。
