# yovoice 模型与音乐工作流对比（2026-10-15）

参考快照：[yovoice catalog](https://github.com/leemysw/yovoice/blob/6c1f024e56d59413fee2a89a7922dffe616d25c2/internal/catalog/catalog.json)，引擎 v0.9.1。

## 覆盖结论

对照 38 个变体，现有本地运行时接入 21 个，另 17 个已纳入清单，但尚未接入安装与推理。已接入不代表已经下载，也不代表当前机器满足内存要求。

## 工作流

| 能力 | 本次实现 | 差距 |
| --- | --- | --- |
| 一句话写歌 | 百炼 qwen-plus 生成标题、风格和分段歌词 | 尚无写歌供应商切换 |
| 编辑与保存 | 风格标签、歌词段落、纯音乐、自动保存当前草稿 | 尚无多作品管理 |
| 歌曲生成 | 现有 MiniMax Music、Mureka、ACE-Step HTTP 后端 | ACE-Step GGUF / YuE2 尚未接入本机进程 |
| 本地模型选择 | 展示完整变体，未接入项不可提交 | 尚无音乐模型一键下载启动 |
| 编曲 | 清单收录 SoundFont | 尚无 MIDI 编辑与渲染 |

## 接入差异

当前本地运行时基于 v0.7.4，支持 IndexTTS、VoxCPM2、OmniVoice、Qwen3-TTS。不能仅复制上游清单就声明新模型可用。Breeze 与 Kokoro 需要请求构造、说话人及文本分块适配；Kokoro bundle 需要多资源下载校验；ACE-Step 的 text2music 路由与 YuE2 的 style/lyrics 请求需独立适配；SoundFont 需要 MIDI 渲染器而非 TTS。升级引擎还需验证旧模型回归、平台资源、许可证及内存调度。

## 完整清单

| 模型 | 变体 ID | 精度 | GiB | 状态 |
| --- | --- | --- | ---: | --- |
| IndexTTS 2.5 | index-2.5-q8 | Q8 | 3.26 | 已接入 |
| IndexTTS 2.5 | index-2.5-f16 | F16 | 4.24 | 已接入 |
| IndexTTS 2.5 | index-2.5-orig | ORIG | 7.34 | 已接入 |
| IndexTTS 2.0 | index-2-q8 | Q8 | 3.38 | 已接入 |
| IndexTTS 2.0 | index-2-f16 | F16 | 4.33 | 已接入 |
| IndexTTS 2.0 | index-2-orig | ORIG | 7.53 | 已接入 |
| VoxCPM2 | voxcpm2-q8 | Q8 | 2.75 | 已接入 |
| VoxCPM2 | voxcpm2-bf16 | BF16 | 4.44 | 已接入 |
| VoxCPM2 | voxcpm2-orig | ORIG | 4.62 | 已接入 |
| OmniVoice | omnivoice-q8 | Q8 | 1.26 | 已接入 |
| OmniVoice | omnivoice-bf16 | BF16 | 1.53 | 已接入 |
| OmniVoice | omnivoice-f16 | F16 | 1.53 | 已接入 |
| Qwen3-TTS 1.7B Base | qwen3-tts-base-q8 | Q8 | 2.51 | 已接入 |
| Qwen3-TTS 1.7B Base | qwen3-tts-base-bf16 | BF16 | 3.91 | 已接入 |
| Qwen3-TTS 1.7B Base | qwen3-tts-base-orig | ORIG | 4.23 | 已接入 |
| Qwen3-TTS 1.7B CustomVoice | qwen3-tts-customvoice-q8 | Q8 | 2.62 | 已接入 |
| Qwen3-TTS 1.7B CustomVoice | qwen3-tts-customvoice-bf16 | BF16 | 3.89 | 已接入 |
| Qwen3-TTS 0.6B Base | qwen3-tts-base-0.6b-q8 | Q8 | 1.85 | 已接入 |
| Qwen3-TTS 0.6B Base | qwen3-tts-base-0.6b-bf16 | BF16 | 2.34 | 已接入 |
| Qwen3-TTS 1.7B VoiceDesign | qwen3-tts-voicedesign-q8 | Q8 | 2.62 | 已接入 |
| Qwen3-TTS 1.7B VoiceDesign | qwen3-tts-voicedesign-bf16 | BF16 | 3.89 | 已接入 |
| Breeze TTS 2 | breeze-tts-2-q8 | Q8 | 4.73 | 待接入 |
| Breeze TTS 2 | breeze-tts-2-q4 | Q4 | 3.53 | 待接入 |
| Breeze TTS 2 | breeze-tts-2-bf16 | BF16 | 6.84 | 待接入 |
| Kokoro-82M 1.0 Official | kokoro-82m-q8 | Q8 | 0.18 | 待接入 |
| Kokoro-82M 1.0 Official | kokoro-82m-bf16 | BF16 | 0.20 | 待接入 |
| Kokoro-82M 1.0 | kokoro-1.0-q8 | Q8 | 0.87 | 待接入 |
| Kokoro-82M 1.1-zh | kokoro-1.1-zh-q8 | Q8 | 0.24 | 待接入 |
| ACE-Step 1.5 Turbo | ace-step-1.5-turbo-bf16 | BF16 | 9.40 | 待接入 |
| ACE-Step 1.5 Turbo | ace-step-1.5-turbo-q8 | Q8 | 5.76 | 待接入 |
| ACE-Step 1.5 XL Turbo | ace-step-1.5-xl-turbo-bf16 | BF16 | 14.23 | 待接入 |
| ACE-Step 1.5 XL Turbo | ace-step-1.5-xl-turbo-q8 | Q8 | 9.97 | 待接入 |
| YuE2 3B | yue2-3b-q8 | Q8 | 4.22 | 待接入 |
| YuE2 3B | yue2-3b-bf16 | BF16 | 7.01 | 待接入 |
| YuE2 3B | yue2-3b-q4 | Q4 | 2.73 | 待接入 |
| MuseScore General | musescore-general-sf2 | SF2 | 0.20 | 待接入 |
| GeneralUser GS | generaluser-gs-sf2 | SF2 | 0.03 | 待接入 |
| SGM-V2.01 | sgm-v2-sf2 | SF2 | 0.23 | 待接入 |
