# 创作能力后端核验（2026-09-09）

本轮为源码审计、隔离单元与 HTTP 测试。没有请求真实付费合成、下载模型或修改用户配置，不把 fixture 结果视为实际云端运行成功。

## 已修复

- 试听、长文配音、故事仅支持通义适配器，却曾读取当前对话 CASCADE_TTS 的密钥与模型。切到其他对话服务后可能把错误服务的凭据发送给通义。现在创作采用独立 studioTtsConfig：当前通义配置或通义专用密钥；其他服务的凭据、模型、音色不会借用。
- 未配置创作合成凭据时，API 返回 503 / studio_tts_unconfigured，不调用合成。已有试听缓存仍可直接读取。
- readiness 新增 studio-tts，区分“当前对话合成”与“故事、有声读物所需通义合成”，configured 不等同 verified。
- 故事合成报告区分角色数与段落数；显式 0 毫秒段落间隔不再被默认间隔覆盖。

## 证据

新增3个测试及原有定向测试总计66项通过，覆盖创作凭据隔离、HTTP缺配置拒绝、设计审核、克隆持久化失败、媒体任务结果、歌曲任务取消、下载边界和付费POST不重试。持续映射见 core-map 的 studio.credentials。

## 本机配置快照（仅布尔，非服务实测）

- studioTtsConfigured: true
- asrConfigured: true
- voiceStudioEnabled: true
- minimax-music configured: false
- mureka configured: false
- ace-step configured: false
- seed-vc configured: false

歌曲四个适配器当前均缺少完整配置；没有执行实际生成。ASR与通义配置存在，账号权限、余额、模型可达性与最终音质仍未实测。克隆是否需公网样本地址取决于具体服务；设计音色需审核后才可合成。

## 仍需明确的能力边界

- 故事与长文 API 当前仅支持通义音色，不代表声音库的所有 provider 均可用于这两个流程。
- 长文/故事为同步 HTTP 合成，不是后台可恢复任务；断开客户端不能据此承诺服务端或云端计费立即取消。后续应单独接任务与取消协议，不能只放一个停止按钮。
- readiness 对配置的检查不验证云端认证，不加载本地模型；ffmpeg/ffprobe ready 仅表示版本命令成功。
