# Phonon / xn-ptts（2026-10-21）

这台 Apple Silicon Mac 可以用 Phonon 自己的 CLI 合成。产品的 audio.cpp GGUF 目录装不了它。本记录只作说明：不写入 `config/local-models/catalog.json`，不写适配器，不下载权重。

它和 [这台机器跑不了的模型](models-we-cannot-run-2026-10-21.zh.md) 不是一类。那份清单里的模型，这台机器安装或调用不了。Phonon 的 `ptts` 可以在这台 Mac 上跑。`qwenaudio models` 装不了它。

## 运行时

仓库：[gradium-ai/xn-ptts](https://github.com/gradium-ai/xn-ptts)。组织名是 `gradium-ai`。

Rust CLI `ptts`，基于 xn / Kyutai Pocket TTS。没有 PyTorch。输出是单声道 24 kHz。代码许可是 MIT OR Apache-2.0。权重不在 git 仓库里。

## 体量与权重

- Phonon 31m：仅英语。公开权重 [gradium/phonon-31m-en](https://huggingface.co/gradium/phonon-31m-en)，Apache-2.0。
- Phonon 40m：按语言的 en / fr / de / es / pt，另有一个多语言检查点。Hugging Face 上是 gated，许可 CC BY-NC 4.0，下载需要 `HF_TOKEN`。

## 量化文件与产品目录

给 ptts / xn 用的量化文件名是 `model.q8.gguf`，旁边还要 `config.json` 和 `tokenizer.json`。产品目录引擎 audio.cpp 读不了这份文件。

`config/local-models/catalog.json` 只有 IndexTTS、VoxCPM2、OmniVoice、Qwen3-TTS。没有 Phonon。

## 这台 Mac

Apple Silicon 上用 `uvx ptts`，或已发布的 CLI。第一次运行会下载公开的 31m。桌面 CLI 覆盖 Apple Silicon 和 Intel。Swift / Core ML 需要 iOS 18+，或 macOS 15+ 的 Apple Silicon。CPU 路径使用 KleidiAI。

本产品不调用这条路径。

## 声音设计与克隆

Voice Designer 和 voice clone 在 Gradium 云上：[studio.gradium.ai](https://studio.gradium.ai/)。计费，需要 API key。选定之后下载 `voice.safetensors`，再在本地合成。预设声音在 `gradium/phonon-voices`。

产品里没有这条云端设计，也不代持 API key。

## 案例应用

[pipecat-ai/ios-little-voices](https://github.com/pipecat-ai/ios-little-voices)，BSD-2-Clause。

端上用的是：Apple SpeechAnalyzer、Apple Foundation Models、Pipecat Audience（[pipecat-ai/audience](https://huggingface.co/pipecat-ai/audience)，32M，Apache-2.0，没有单独的 GitHub 仓库）、Phonon 31m q8（经 ptts 的 CPU 路径）。

构建说明写的是 macOS 27 / Xcode 27 / iOS 27，和这台机器当前的系统对不上。应用里没有 Voice Designer。
