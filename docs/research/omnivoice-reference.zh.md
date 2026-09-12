# OmniVoice 参考分析

> 官方仓库：[k2-fsa/OmniVoice](https://github.com/k2-fsa/OmniVoice)  
> 记录日期：2026-09-12  
> 结论：适合作为聆界的本地多语种 TTS / 声音克隆候选；CLI 适配器已接入，但模型 Worker 仍需本机验证

## 它是什么

OmniVoice 是 K2-FSA 发布的多语种零样本 TTS，官方 README 描述支持 600+ 语言，提供三种生成方式：参考音频克隆、自然语言声音设计和自动选音色。它还支持非语言事件标记（如 `[laughter]`）、中文拼音声调纠正、英语音素纠正、速度和固定时长控制。

模型输出为 24kHz 音频。官方建议声音克隆使用 3–10 秒参考音频；参考音频和目标文本使用同一语言时，通常更利于保持目标语言的发音。官方给出 RTF 约 0.025 的吞吐数据，但这是模型推理指标，不包含 Gateway、网络、音频播放和 UI 延迟。

## 对聆界的价值

### 声音设计和声音克隆可以共用一个入口

OmniVoice 的 `ref_audio + ref_text` 和 `instruct` 是同一个生成 API 的两种模式。聆界的声音设计、声音克隆和声音库可以共用一个 Voice Profile 流程：

```text
参考音频 / 声音描述
          ↓
生成或保存 Voice Profile
          ↓
试听 → 命名 → 设为默认音色 → 在工作室 / 故事 / 有声读物复用
```

这样可以避免声音设计页、克隆页和工作室各自维护重复的音色 ID。

### 对中文、方言和拟人化表达有直接参考意义

官方声音设计属性包括性别、年龄、音高、耳语、英语口音和中文方言，示例中包含四川话、陕西话等属性。非语言标记可用于轻笑、叹气和疑问等表达，这与聆界希望实现的更自然、更有情绪的 Voice Agent 方向一致。

这些能力应在 UI 中表现为可解释的控制项，例如“音色描述”“方言/口音”“表达事件”“发音修正”，不能只显示一个无法理解的模型名称。

### CLI 和批量接口适合 local-first

仓库同时提供 `omnivoice-demo`、`omnivoice-infer` 和 `omnivoice-infer-batch`。聆界可以把它作为外部 Worker，通过 CLI 或 HTTP 包装接入，保持客户端核心与 Python/PyTorch 解耦：

```text
聆界 Gateway
   ├─ 发送文本、参考音色、方言和取消信号
   ├─ 接收音频块、进度和错误
   └─ 保存模型版本、设备、采样率和 Voice Profile
             ↓
       OmniVoice Worker
```

## 建议的接入顺序

1. 先登记模型能力和许可证，UI 显示“本地候选 · 待验证”，不能冒充已安装。
2. 用 3–10 秒中文男性参考音频完成一次克隆烟测，验证 24kHz WAV、中文文本和无参考文本自动转写。
3. 验证中文声音设计：男性、年龄、低/高音、四川话或陕西话，并保存实际输出供盲听。
4. 接入取消、超时、进度和错误分类；不能把完整生成阻塞成“服务无响应”。
5. 在有声读物和视频配音中先使用分段批量模式，记录首音、段耗时、RTF、峰值内存和失败重试。
6. 完成后再评估是否加入对话级联；实时对话必须单独测 TTFA、打断和尾延迟，不能沿用批量 RTF。

## 不应直接照搬的部分

- 不把 OmniVoice 作为默认实时对话 TTS。它目前是本地候选，流式协议和 Mac 实测数据尚未在聆界验证。
- 不把“600+ 语言”当作每种语言质量保证，中文方言必须逐项试听和转写回测。
- 不把 2B 参数或 RTF 直接等同于内存、首音和全双工能力；还要计算 PyTorch、声学组件、参考音频和 Worker 开销。
- 不允许无授权克隆公众人物或其他个人声音；Voice Profile 保存时应记录来源、授权状态和删除入口。

## 在聆界模型库中的登记

已加入 `web/src/model-selection-guide.js`：

- 分类：TTS；场景：本地、级联、实时候选、长音频、方言合成；
- 状态：CLI 适配器已注册，但模型、Python 环境和参考音色未验证，不显示为已就绪 Provider；
- 设备：支持 CUDA / MPS / XPU 的外部 Worker 候选；
- 展示：声音克隆、声音设计、非语言事件、发音控制、CLI / 批量路径；
- 许可：仓库标注 Apache-2.0，并在 UI/文档保留负责任使用要求。

## 参考来源

## 本机安装评估（2026-09-12）

当前机器为 Apple M5 Pro、18 核、48GB 内存、arm64，PyTorch 2.12 已安装且 MPS 可用；但 Python 为 3.14.6，`omnivoice-infer` 尚未安装，模型权重也未缓存。硬件推理条件看起来足够做本地实验，但官方 README 没有给出 Apple Silicon 的峰值内存、首音和长文本稳定性数据。

本机数据盘只有约 88GiB 可用，已使用约 90%。OmniVoice 是 2B 级 PyTorch 模型，还需要 Transformers、音频依赖和缓存；完整安装实际占用不能按“2B 参数 = 2GB”估算。考虑到磁盘余量、Python 3.14 的第三方依赖兼容性和 MPS 未实测，当前不直接下载权重或安装到项目环境。

建议等需要真实音频验证时，再使用独立 Python 3.11/3.12 虚拟环境，先做磁盘和依赖预检，再下载模型并只运行 10 秒中文样本。验收至少记录峰值内存、生成耗时、RTF、首音时间和长文本失败率；若峰值内存超过 20GB 或持续占用影响客户端，就保留现有 Piper / 云端 TTS，不把 OmniVoice 设为默认。

- [OmniVoice README](https://github.com/k2-fsa/OmniVoice/blob/master/README.md)：能力、安装、Python API、CLI 和性能口径。
- [声音设计说明](https://github.com/k2-fsa/OmniVoice/blob/master/docs/voice-design.md)：性别、年龄、音高、口音、方言等属性。
- [生成参数说明](https://github.com/k2-fsa/OmniVoice/blob/master/docs/generation-parameters.md)：速度、时长和推理参数。
