# 本地音乐启动前检测

## 为什么 yovoice 能运行，而本次聆界被拦截

2026-10-15 读取 yovoice main 的 `internal/engine/engine.go`、`request.go`、`catalog.go`。其 ACE-Step / YuE2 使用 audio.cpp 引擎；启动配置含 lazy_load=true、max_loaded_models=1、idle_unload_ms=300000，切换运行键时停止前一个引擎。来源：https://github.com/leemysw/yovoice/blob/main/internal/engine/engine.go

聆界本轮新增的是独立 mlx-Yue CLI 适配器，而不是 yovoice 的 audio.cpp YuE2 路径。当前本机 mlx-Yue 的 `GPUExecution._check_sample` 在系统压力不等于 1、可用内存不足 2 GiB、进程超过预算或新增交换超限时拦截。16 GiB 是当前适配器的进程预算，不是 YuE2 所有引擎的统一最低要求。不能从一次该保护失败推出机器不支持，也不能推断 yovoice 在相同参数下的内存占用。

## 已实现

- 检查 Python 可执行路径、模型/VAE 必要非空文件、运行时依赖、Apple Silicon/系统版本/Metal、总内存、当前可用内存、系统内存压力、电源与 FFmpeg。
- 检测只导入设备 API 和包元数据，不加载权重、不下载、不生成。
- 页面展示逐项结果、处理建议、检测时间与重新检测按钮。失败时禁用生成。
- 服务端在任务创建前再检查，失败返回 409，任务列表不新增记录；真正运行适配器前再检查一次，防止排队后状态变化。
- 文件存在检查不等于完整性哈希验证；检测通过不等于整曲稳定性或音质验收。

本机轻量检测：Apple M5 Pro、48 GiB、macOS 26.4.1、Metal、Python/权重/FFmpeg、电源均通过；当时可用约 11.3 GiB，唯一阻塞项为系统压力 level=2。数值是时间快照，以重新检测为准。

## 验证与剩余工作

17 项音乐/预检相关测试通过，覆盖资源判定、文件缺失、探测失败、阻止创建任务、原有生成协议和持久化。按用户要求，本轮不做加载后的生成测试。

audio.cpp 音乐运行时与权重管理仍需单独接入和兼容回归；当前检测不能代替该工作。也未比较同一歌曲在两个引擎下的实际峰值内存或音质。
