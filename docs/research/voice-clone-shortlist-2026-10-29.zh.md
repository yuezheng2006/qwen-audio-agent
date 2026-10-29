# 配音与声音克隆：先记下的 5 个

2026-10-29。这是选型备忘，不是实测排名，也不是已经全部接入的清单。克隆真人声音前先拿到授权。

| 顺序 | 模型 | 适合 | 链接 |
| --- | --- | --- | --- |
| 1 | MiniMax Speech / Audio | 中文音色克隆和长文本。小说、有声书、短视频口播 | https://minimax.io/audio |
| 2 | Qwen3-TTS | 开源，多语言和声音克隆，可以自己部署 | https://github.com/QwenLM/Qwen3-TTS |
| 3 | ElevenLabs | 自然度、情绪和语气。剧情旁白、有声书 | https://elevenlabs.io |
| 4 | Fish Audio / Fish Speech | 开源克隆里的热门选择。多语言、情感、流式，本地部署优先看它 | https://github.com/fishaudio/fish-speech |
| 5 | Microsoft VibeVoice | 开源长音频。超长文本和多人对话，播客、访谈 | https://github.com/microsoft/VibeVoice |

用法：中文先看 MiniMax 和 Qwen。要更像真人说话的劲儿，看 ElevenLabs。想在本机跑、少花钱，重点看 Fish Speech 和 VibeVoice。

## 和本仓的关系

记下时，声音设计页已经能选通义、Fish、海螺（MiniMax）。默认分别是 Qwen Audio 3.1 Plus、Fish Voice Design 1（保存后用 Drama 3）、Speech 2.8 HD。这些是云端接口，不等于已经跑过真实创建，也不等于下面的开源仓库已经装进本机。

| 建议 | 本仓现状 |
| --- | --- |
| MiniMax Speech / Audio | 云端声音设计已接，合成默认 Speech 2.8 HD。可用音色可以进入配音。未向 MiniMax 真实提交过创建 |
| Qwen3-TTS | 云端设计走 Qwen Audio 3.1。开源 Qwen3-TTS 的本机权重另在本地模型目录，和云端不是同一个入口 |
| ElevenLabs | 未接入 |
| Fish Speech | 云端设计是 Voice Design 1，合成是 Drama 3。可用音色可以进入配音。开源仓库还不是本机默认引擎 |
| VibeVoice | 未接入 |

未改产品代码。下一步如果要接，先核对许可证和真人授权，再决定是云端 API 还是本机权重。
