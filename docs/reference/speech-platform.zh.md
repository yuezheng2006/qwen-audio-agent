# 本机语音平台协议

Gateway 提供一套供 Web、Electron、CLI 和本机 Agent 复用的语音能力入口：

```text
GET  /api/speech/capabilities
POST /api/speech/transcribe
POST /api/speech/synthesize
POST /api/speech/clone
```

当前协议版本是 `qwen-audio-agent.speech.v1`。这些入口复用已有的 Voice Studio、音色 Profile、模型目录和本地运行时，不直接把某个 TTS/ASR 引擎暴露给客户端。

## 能力发现

```json
{
  "protocol": "qwen-audio-agent.speech.v1",
  "data_policy": "local_gateway",
  "operations": {
    "transcribe": true,
    "synthesize": true,
    "clone": true
  },
  "foundations": [{
    "id": "speech.asr",
    "terms": ["STT", "ASR"],
    "state": "configured",
    "provider": "dashscope",
    "lifecycle": {
      "supported": true,
      "integrated": true,
      "configured": true,
      "verified": false
    }
  }]
}
```

`data_policy=local_gateway` 表示请求先经过本机 Gateway；具体 provider 是否把音频发送到云端，仍由 provider 配置和界面上的数据边界提示决定。

`foundations` 是基础语音链路的统一事实源，当前包含 STT/ASR、KWS、VAD 和 AEC。
生命周期必须逐级理解：`supported` 表示产品支持该概念，`integrated` 表示已有实现，
`configured` 表示当前配置完整，`verified` 才表示真实音频探针已经通过。客户端和 Agent
不得把“已配置”表述成“已实测”。

`availability` 与生命周期分开：`active` 表示当前语音链路正在使用，`inactive` 表示已有
配置但当前 Provider 路径不使用，`client-dependent` 表示状态由桌面、Web 或其他采集端
决定。KWS 与 AEC 属于客户端能力，Gateway 不能仅凭自己的配置或操作系统宣称它们已启用。
探针通过时可附带 `verifiedAt` 与不含凭证的 `evidence`；没有探针证据时必须保持
`verified=false`。Gateway 会在本进程内保存成功回执：真实转写完成会验证 ASR，实时
端点事件会验证 VAD；重启后回执清空，避免用旧进程证明当前设备、网络或 Provider。

## 转写

```json
{
  "source": "/absolute/path/to/recording.wav",
  "language": "zh",
  "provider": "local"
}
```

响应由当前 ASR provider 返回。未配置 ASR 时必须返回结构化 `asr_unavailable`，不能静默切换到云端。

## 合成

```json
{
  "text": "把这段文字交给我的声音。",
  "profile_id": "voice-profile-id",
  "style": {
    "speed": 1,
    "tone": "自然"
  }
}
```

默认返回 `audio/wav`。请求头包含 `Accept: application/json` 时返回 `audio_base64`、`report` 和 `voice_match`，方便 CLI 或 Agent 保存文件而不需要理解内部 provider。

## 克隆

```json
{
  "label": "我的声音",
  "provider": "gemini",
  "sample_data_url": "data:audio/wav;base64,...",
  "consent_data_url": "data:audio/wav;base64,..."
}
```

克隆入口只接受本机访问；需要 consent 的 provider 必须显式提供同一说话人的授权音频。返回的 Profile 状态仍沿用 `draft → cloning → ready / failed`，前端可以继续通过 Voice Studio Profile API 管理它。

## 安全边界

- 所有 `/api/speech/*` 写入和音频处理入口只接受本机身份。
- 不把 provider API Key、模型路径或内部运行时对象返回给客户端。
- 文件路径由 provider / runtime 自己做边界校验；客户端不获得任意路径读写权限。
- 统一入口只定义能力和回执，不改变 Realtime 对话协议，也不把长任务塞进实时语音轮次。


### 本地运行时安装保护（2026-10-06）

同一进程对相同 audio.cpp 版本/后端的重复安装请求共享一个操作；其他进程持有安装锁时返回 `LOCAL_RUNTIME_INSTALL_BUSY`。每次安装使用独立暂存及下载目录。安装失败保留原目录，替换失败回滚；重试前移除本次拥有的锁。若进程被强制杀死留下锁目录，先确认没有安装进程再移除错误信息指定的锁目录。

缓存需同时匹配版本、后端、制品清单及哈希元数据，并且实际可执行文件在运行时目录内；仅存在 runtime.json 不代表可用。Linux 默认模型目录为 `${XDG_DATA_HOME:-$HOME/.local/share}/qwen-audio-agent/models`，macOS/Windows 保留原生目录。平台目录支持不代表 audio.cpp 已提供对应平台预编译运行时。
