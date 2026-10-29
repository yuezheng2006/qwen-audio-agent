# 这台机器跑不了的模型（2026-10-21）

机器：Apple Silicon Mac（darwin）。产品能在本机安装的语音模型只有 audio.cpp GGUF。下面只记已经核对、今天不能在这台机器上安装或调用的条目。不新增适配器，不下载权重，也不把它们写成可调用模型。

## 本地边界

`config/local-models/catalog.json` 没有 Ming、MegaTTS3、Drama TensorFold。`qwenaudio models` 装不了它们。级联里已有的 `ming` 与 `tensorfold` 只是 HTTP 指针：服务必须由别的机器先跑起来。

## Ming-3.0

五个权重，许可 MIT。官方仓库：

- [Ming-3.0-tts](https://github.com/inclusionAI/Ming-3.0-tts)：TTS 0.5B、TTS Tiny
- [Ming-3.0-asr](https://github.com/inclusionAI/Ming-3.0-asr)：ASR Tiny
- [Ming-3.0-audio-flash](https://github.com/inclusionAI/Ming-3.0-audio-flash)：Audio Flash、Audio Tiny

不在 audio.cpp 目录。官方运行时是 NVIDIA / CUDA：SGLang、vLLM-Omni、PyTorch。魔搭 `SupportApiInference` 为 false：权重可以下载，没有本产品能调用的托管推理。级联 `ming` sidecar 只有别人已经把 HTTP 服务跑起来才有意义。这台 Mac 不能安装并运行它们。

Audio 家族是理解模型：音频编码器 + MoE，可选 Talker 做口语回答。不是可替换的本地 TTS。

公开数字已与材料对齐，本机未复现：

- ASR Tiny：8.6B 总参 / 2B 激活；中文错误率 3.55，英文 3.99。
- Audio 非思考：MMAU Flash / Tiny 82.00 / 75.90；VoiceBench 86.74 / 74.29。
- TTS Seed-TTS WER：0.5B 中文 0.800% / 英文 1.584%；Tiny 中文 0.820% / 英文 1.666%。

## MegaTTS3

[bytedance/MegaTTS3](https://github.com/bytedance/MegaTTS3)，Apache-2.0，字节跳动与浙江大学。DiT 约 0.45B；WaveVAE 为 24 kHz → 25 Hz。

不能做克隆：WaveVAE encoder 权重未公开。推理要求预先提取的 `.npy`。环境是 Linux、Python 3.10、PyTorch 2.6。没有 macOS 路径，也没有官方 HTTP API。Hugging Face Space 当时是 `RUNTIME_ERROR`，而且同样要 wav 加 npy。不登记为 sidecar。

## Drama TensorFold

[plotarmordev/drama-tensorfold](https://github.com/plotarmordev/drama-tensorfold)。引擎代码 Apache-2.0；权重是 `fishaudio/drama-3`，Fish Audio Community License。这是 CUDA 引擎，不是 SGLang-Omni。

README：Linux、CUDA 13、NVIDIA GB10，加载约 88 GiB；状态 testing / not qualified。这台 Mac 不能跑，也不会在这里下载权重。

`CASCADE_TTS_PROVIDER=tensorfold` 已在仓库里。它指向远端或另一台 GPU 上的 HTTP，不是本机引擎。本记录不删除该指针，也不扩展接入。

## Qwen-Audio ASR-Next

技术报告描述情感、环境声、事件时间和音频问答。百炼 ASR 文档没有对应模型 ID。`qwen-audio-3.1-asr-flash-filetrans` 是带时间戳和说话人的文件转写，不是 ASR-Next。今天不可调用。不编造 ID。

## 不是这条

Phonon 不在本清单。这台 Mac 能执行 `ptts`；装不了的是本产品的 audio.cpp GGUF 目录。说明见 [Phonon / xn-ptts](phonon-xn-ptts-2026-10-21.zh.md)。

Fish Audio Drama 3 自托管（SGLang-Omni）要 NVIDIA。Fish 云端 API 可以调用，不在本清单。

Qwen-Audio 3.1 里已有官方 ID、经 DashScope 可调用的是：`qwen-audio-3.1-asr-flash-streaming`、`qwen-audio-3.1-asr-flash-message`、`qwen-audio-3.1-asr-flash`、`qwen-audio-3.1-asr-flash-filetrans`、`qwen-audio-3.1-tts-flash`、`qwen-audio-3.1-tts-next`、`qwen-audio-3.1-realtime-plus`。不要把整代 3.1 当成跑不了。
