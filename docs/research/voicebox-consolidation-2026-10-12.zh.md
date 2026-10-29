# Voicebox 对照与能力收敛

核对日期：2026-10-12。上游：jamiepine/voicebox，HEAD `8af7efe62fab8d33e2a5dfbedabaa45f68a5184f`，提交时间 2026-10-07 01:17:56 UTC。本次读取官方 GitHub 源码，未安装或运行 Voicebox 推理模型；没有速度、质量或稳定性胜出的实测结论。

结论：保留我们已有的实时 VoiceAgent、本地听写和创作路径；优先统一它们的就绪检查、任务生命周期、错误恢复与音色资产。Voicebox 保持可选外部服务，不引入另一整套 Python/MLX/PyTorch 运行时作为桌面默认依赖。不以模型数量或页面数量作为完成度。

## 能力差异与收敛决定

| 能力 | Voicebox 证据 | 本仓现状 | 收敛决定 |
| --- | --- | --- | --- |
| 本地克隆、预设音色、文本设计 | README、后端引擎注册与 profile API；各引擎能力不同 | audio.cpp 模型目录、云端克隆服务、GUI 样本预检；目录条目不等于推理已验证 | 固定一条本地与一条云端克隆验收链路，其他引擎保持可选；不再新增平行克隆入口 |
| 生成队列 | `services/task_queue.py` 串行生成，区分等待与运行任务 | MediaJob 的 jobs/outputs/controllers/owners 主要为进程内 Map | 优先持久化任务状态与归属；重启标记中断，用户显式重试；不能自动重发收费任务 |
| 崩溃恢复 | `app.py` 启动时将遗留 generating/loading_model 标成 failed | 各子系统恢复方式不统一 | 借鉴明确终态，不能把上游“恢复”误写为断点续算 |
| 打断/取消 | `/generate/{id}/cancel` 接受排队或运行任务取消请求 | 原 Voicebox 适配器只设置本地 aborted 标记 | **本轮已修复**：取消请求、轮询等待与音频转换；已知任务发送远端取消，最多等待 2 秒 |
| 音频协议 | `/speak` 返回 generation JSON；`/audio/{id}` 返回文件 | 原适配器把文件字节直接交给 PCM 播放器 | **本轮已修复**：WAV 转单声道 PCM16，并重采样到播放采样率；错误格式不播放 |
| 生成失败/超时 | 持久化 generation 状态、失败重试 API、SSE | 原适配器各阶段独立超时，状态失败可能轮询两分钟 | **本轮已修复**：全流程共享 120 秒预算，失败状态/HTTP 错误立即结束；不自动重发生成 POST |
| 模型生命周期 | 后端实例加锁、显式 unload、清理 voice prompt cache | 已有 asset/runtime manager，Omni 听写有独立生命周期 | 下一步统一任务级资源占用与就绪状态；先保留已验证运行时，不移植整套模型管理器 |
| 听写、录音资产 | README 描述 Captures 原音+转写、再次识别、提升为音色样本 | 已有本地专业听写实测；转写、听写、克隆入口仍较分散 | 先统一音频资产及 transcript 引用，避免重复上传和重复识别；不将 README 宣传等同本机验证 |
| 音色/生成版本 | README 描述 profile 导入导出、effects/takes 版本与源关系 | gallery、profile 已有；与制作工程/参考样本关联仍需补齐 | 先把一个音色在对话、合成、故事中复用与失败重试走通，再做复杂编辑器 |
| 实时轮次决策 | 本次检查材料不能证明其等同我们 VAD/KWS/轮次决策栈 | 已有相应模块；模型存在不等于场景准确率成立 | 保留自身方向，以误打断、漏唤醒、取消后残留播放的场景测试验收 |
| 桌面易用性 | README 描述全局热键、权限引导、悬浮状态、目标输入框粘贴 | Tauri 桌面、听写 GUI、应用打包已有 | 不在本轮迁移全局输入系统；优先统一加载、取消、失败、重试呈现 |

## 发布范围与证据分层

这是本轮确定的收敛标准；尚未据此批量改动 GUI 菜单或禁用已有适配器。

| 层级 | 范围 | 可以向用户承诺什么 |
| --- | --- | --- |
| 本机已验证路径 | SGLang Omni 本地专业听写、样本 PCM 预检，以及既有 QA 记录明确跑通的场景 | 对已记录系统、模型版本和样本有效；不扩大到所有设备/语言/模型 |
| 可选适配 | Voicebox 外部服务、其他有适配器但没有当前整场景实测的服务 | 用户自行准备服务/模型后可配置；Voicebox 本轮有协议测试及真实 FFmpeg 解码验证，模型推理仍未验证 |
| 待验证候选 | 只有目录、模型名称、研究文档的条目 | 仅供研究与后续验收，不标“可用”，不自动下载或进入默认路径 |

一个能力进入默认推荐路径必须同时满足：版本固定；依赖检查通过；真实场景成功；取消/超时/服务断开有终态；模型资源释放有证据；打包后复验。将“参数已配置”“程序能启动”“推理通过”分开显示。

## 本轮代码变更

`server/src/voice/cascade/adapters/voicebox-tts.mjs`：

- 对齐 `/speak` 的 profile/engine/personality 请求。显式 personality=false，避免 Voicebox 的默认人格二次改写 VoiceAgent 已确定的回复。移除上游不支持的 sample_rate/format 请求字段。
- finish 幂等，同一实例不重复提交生成；不做隐式重试或服务切换。
- 使用共同 AbortSignal 管理请求、轮询间隔和 FFmpeg 转换；已知 generation id 可发出远端取消请求。
- 官方异步结果要求 WAV 文件，转换为指定采样率、单声道、PCM16；兼容旧式直接 PCM 响应，但拒绝空音频与奇数字节。下载上限 32 MiB，FFmpeg 输出同样有上限，临时文件 finally 清理。
- 状态 404/500、未知状态立即失败；generation 失败消息传递到调用方。

取消边界：远端取消是尽力而为，不代表 GPU 推理立即停止。网络在 POST 已提交但任务 id 尚未返回时断开，本地无法可靠取消未知远端任务；因此不自动重试。上游 `/speak` 还发布 speak-start 事件，Voicebox 桌面客户端的同步播放行为需真实双客户端测试后决定是否改用另一接口。

## 后续稳定性工作顺序

1. **任务恢复**：统一持久化 task id、owner、状态与产物引用；启动时处理遗留运行任务。验收强制退出/重启、产物不丢失、跨用户不可读取、不会重复产生远端费用。
2. **任务级就绪检查**：按“听写/克隆/故事”检查实际所选模型、音色、凭据与运行时，修复 `studio-readiness.mjs` 对故事合成固定按 DashScope 判断的偏差。
3. **一个音色闭环**：导入样本→质量检查→参考文本→创建音色→试听→用于 Agent 和故事→失败重试；样本与元数据只保存一份。
4. **固定回归场景**：录音权限拒绝、模型缺失、断网、连续打断、取消后立即重试、重启恢复、打包后冷启动。只有这些通过，再讨论增加模型或复杂制作页面。

以上四项是后续工作，并非本轮已全部实现。

## 源码与验证

- [上游固定提交](https://github.com/jamiepine/voicebox/tree/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f)
- [真实 speak 请求](https://github.com/jamiepine/voicebox/blob/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f/backend/routes/speak.py)
- [音频文件响应](https://github.com/jamiepine/voicebox/blob/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f/backend/routes/audio.py)
- [串行队列](https://github.com/jamiepine/voicebox/blob/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f/backend/services/task_queue.py)
- [启动恢复](https://github.com/jamiepine/voicebox/blob/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f/backend/app.py)
- [模型生命周期](https://github.com/jamiepine/voicebox/blob/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f/backend/backends/__init__.py)

验证记录：`output/qa/2026-10-12/voicebox/regression.log`。20 项测试通过，涵盖适配器、TTS registry、媒体合成与 runtime；其中使用仓库真实 WAV 文件调用本机 FFmpeg 检查 16→24 kHz 重采样，不是仅断言 mock 参数。未进行 Voicebox 模型端到端推理、原生 GUI 操作或音色相似度比较。

项目代码 MIT；模型权重许可需要逐模型核对，不可由项目 MIT 推导所有模型可商用。本轮独立实现协议适配，未复制上游引擎代码或下载权重。

打包验证：`output/qa/2026-10-12/voicebox/package-smoke.json` 确认包内适配器与源码一致，并使用包内 Node、FFmpeg 将实际 WAV 转为 47,040 字节 PCM。此检查验证发布资源，不代表 Voicebox 模型端到端推理成功。

### 后续落地：任务恢复

同日后续已实现转录/配音任务的持久化、重启中断处理、用户隔离，以及转录 GUI 的最近任务入口。详细行为、限制与验证见 [媒体任务恢复](../reference/media-job-recovery.zh.md)。不会自动重新推理，尚未实现断点续算、任务保留策略或统一场景就绪检查。
