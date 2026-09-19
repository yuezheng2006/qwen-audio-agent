# LiveAvatar 数字人

Web 对话**目前不展示「数字人」入口**。口型同步、中文表现和全双工都未产品验收，协议与 Gateway 适配仍保留，验收后再打开界面。

后台 Agent、工具和记忆继续由当前 Gateway 管理。无需配置 GPT-Live 或 OpenAI Key。

## 配置和使用

将以下配置写入项目 `.env.local` / `.env`，或用户配置目录的 `config.env`（默认 `~/.config/qwaudio/config.env`），然后重启 Gateway：

```dotenv
LIVEAVATAR_API_KEY=你的LiveAvatar密钥
LIVEAVATAR_SANDBOX=true
```

入口重新打开后：进入 Web 的「对话」，点击音频控制条上的「数字人」。只有用户点击才创建云端会话；默认不会自动启动或在重连后自动续费。麦克风仍使用现有开关，文字输入也可以驱动数字人回复。

Sandbox 固定使用 Wayne 形象，单次约一分钟，不消耗 LiveAvatar credits。若浏览器禁止声音自动播放，点击视频上的「点击播放数字人」；媒体可播放前仍使用普通语音。点击「关闭数字人」恢复普通语音。麦克风静音不会结束数字人会话；关闭页面会释放云端会话。

正式模式需要账号有可用额度，并配置自己的形象 ID：

```dotenv
LIVEAVATAR_SANDBOX=false
LIVEAVATAR_AVATAR_ID=你的形象UUID
LIVEAVATAR_MAX_SESSION_SECONDS=300
LIVEAVATAR_IDLE_SECONDS=60
```

`LIVEAVATAR_MAX_SESSION_SECONDS` 默认为 300 秒，允许 60–3600 秒，也受账号套餐限制。Sandbox 固定为 60 秒。`LIVEAVATAR_IDLE_SECONDS` 是无听/说之后的停表，默认正式 60 秒、Sandbox 20 秒，范围 5 秒到最长会话时长。麦克风静音不会续时，也不会立刻结束会话。LITE 按会话时长计费，模型费用另计。API Key 仅保留在服务端；浏览器只得到当前房间的订阅凭据。

## 行为与边界

- 当前入口为 Web 对话；桌面悬浮球和 TUI 保持原有显示方式。
- 数字人控制通过现有鉴权 WebSocket 和 `avatar.output` 能力协商。仅当前持有语音输出的客户端能够启动。
- 等待 LiveAvatar 媒体连接就绪、浏览器订阅音视频且允许播放后再切换输出。切换会停止当前回复，下一条回复进入新的输出方式。
- 每个回复有独立 utterance ID；音频按 PCM16、单声道、24 kHz 发送。其他采样率经过有状态重采样；直接转发 24 kHz 音频。
- `audio.done` 封口，数字人的说话事件映射到现有播放状态。打断清空数字人缓存并取消当前回复；迟到事件不会确认已取消的播放。
- 浏览器关闭、媒体中断、语音所有权转移、休眠、无语音空闲和最长会话时长会释放云端会话。失败时取消未播完的回复，后续回复恢复普通语音，不重放残缺句子。
- 媒体侧开始/结束事件仍可能领先于浏览器实际听到的时间，当前不提供逐字字幕与口型的精确同步。真实网络延迟、中文口型和套餐限制需用账号实测。
- 工具驱动的知识卡、复习面板和 GPT-Live Provider 不包含在这一版。

## 协议

客户端先协商 `avatar.output`，然后发送带 GCP `event_id` 的事件：

| 方向 | 事件 | 内容 |
| --- | --- | --- |
| 客户端 → Gateway | `avatar.start` | 按服务器配置创建会话 |
| Gateway → 客户端 | `avatar.state` | `off / connecting / ready / active / stopping / error`；`ready` 包含 `sessionId` 和 `room: {url, token}`；`error.reason` 含 `session_idle`（无听/说停表）与 `session_expired`（最长时长） |
| 客户端 → Gateway | `avatar.ready` | `{sessionId}`，确认媒体已可播放 |
| 客户端 → Gateway | `avatar.stop` | 可选 `reason: disabled / playback_unavailable` |

凭据事件不写入 Task replay。媒体断开时采用释放并回退的策略，不自动重建付费会话。

## 验证

```sh
node --import ./scripts/test-runtime-isolation.mjs --test server/test/liveavatar-*.test.mjs
node --test web/test/avatar-room.test.mjs web/test/audio.test.mjs
node --test web/integration/liveavatar.test.mjs
npm run build --workspace web
```

自动测试使用模拟 LiveAvatar API、媒体 socket、Realtime Provider 和浏览器房间，不消耗云端额度。真实联调应检查首次发声、连续打断、关闭页面后会话释放、空闲停表和异常回退。

参考：[HeyGen 参考实现](https://github.com/heygen-com/liveavatar-gpt-live-demos)、[LITE 事件](https://docs.liveavatar.com/docs/lite-mode/events)、[Sandbox](https://docs.liveavatar.com/docs/sandbox-mode)、[计费](https://docs.liveavatar.com/docs/faq/credits)、[Sketchpad Live 会话信封](../research/sketchpad-live-reference.zh.md)。
