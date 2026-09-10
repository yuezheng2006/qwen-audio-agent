# 声音设计接入与验证

## 已接路径

在现有 DashScope 供应商下增加声音设计；使用 `cosyvoice-v3.5-plus`，调用 HTTP customization 的 `voice-enrollment/create_voice`，传声音描述与试听文稿。此模型可复用当前 SpeechSynthesizer WebSocket 合成适配器，生成音色持有固定 targetModel，后续合成必须使用相同模型。

重要：当前默认 `qwen-audio-3.0-tts-flash` 与 plus 不支持声音设计。没有直接把默认克隆接口标为设计可用。Qwen 专属 Voice Design 使用另一协议，本轮没有冒充已接。

官方证据（2026-09-08 核对）：

- [声音设计 API](https://help.aliyun.com/zh/model-studio/voice-design-api-references)：请求字段、预览 Base64 WAV、创建与审核状态查询。
- [国际版 API 更新说明](https://www.alibabacloud.com/help/en/model-studio/voice-design-api-references)：明确 qwen-audio-3.0-tts-flash/plus 不支持声音设计，旧域名仍可用。
- [实时语音合成](https://help.aliyun.com/zh/model-studio/realtime-tts-user-guide)：CosyVoice 3.5 仅北京地域，支持设计/复刻音色。
- [WebSocket 客户端事件](https://help.aliyun.com/zh/model-studio/cosyvoice-client-events)：复用 audio/tts/SpeechSynthesizer 的流式协议。

## 用户流程与资产状态

独立 VoiceDesignPanel 负责名称、声音描述、试听文稿，以及已有设计的选择。客户端能力查询要求供应商已接设计且配置了密钥，界面明确北京地域与云端调用。配置存在不等同于权限/额度已实测。

创建成功先保存至统一 profile store，`source=design`、`status=draft`。不因收到远端 ID 就直接标记可用。用户检查状态时查询 `query_voice`：OK 才 ready，DEPLOYING 继续 draft；未知状态视为协议异常并保留本地原状态，UNDEPLOYED 为 failed。审核通过后才允许在工作室使用。检查失败保留此前保存的 ID 和状态，避免瞬时网络故障丢失已创建资产。

创建返回的试听音频可在当次页面播放；没有触发另一次收费试听生成。重新打开后可从统一库找回设计并继续检查。组件 open=false 会暂停音频。未增加另一套声音库。

接口：`POST /api/voice/design`、`POST /api/voice/design/:profileId/status`。两者都沿用请求身份的 owner；不能用另一个 owner 查询设计。UI 导航由 UI 子任务接入。

## 验证边界

仅使用模拟供应商响应与临时 profile store；没有发送真实云端创建/查询/合成请求，没有消费账户额度。

自动化覆盖官方请求字段和固定模型、未配置不发请求、输入校验、跨 owner 拒绝、审核状态迁移、查询失败保存资产、403/缺 voice_id 拒绝，以及 HTTP 路由错误。现有克隆、服务、路由回归一起运行。UI 与最终构建由主任务和 UI 子任务统一验证。

尚未实测真实账号地域/权限、审核时长、声音效果。远端创建成功但本地写盘失败时，接口与界面返回远端 ID 和模型以便导入恢复；整个 Gateway 请求超时仍可能需要在供应商控制台找回资产；界面提示检查声音库再重试，未实现跨进程请求幂等或云端全量音色导入。

补充交叉审阅：未审核的设计音色在 preview、narrate/story 解析入口均拒绝；OK 状态刷新保留正在使用的 confirmed 状态，并在异步查询后重新读取，避免覆盖同期确认操作。预览合成补齐 targetModel 字段兼容，避免误用默认 Qwen 模型。最终本组 51 项测试与 ESLint 通过。
