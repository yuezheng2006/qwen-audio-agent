# 参考仓库源码同步 — 2026-10-13

本次同步 VoiceStudio、Voicebox、Yovoice、VoiceMem、SGLang Omni/Voxt。五个固定版本共 **7,465 个普通文件**，下载后逐文件计算 Git blob SHA-1，并与 GitHub 固定提交的完整树核对。提交、比较基线、变更清单、文件数和快照路径见 [本次固定清单](data/reference-sources-2026-10-13.json)；后续同步使用 [最新清单](data/reference-sources-latest.json)。

| 仓库 | 本次 HEAD | 相对基线 | 文件数 |
| --- | --- | --- | ---: |
| [debpalash/VoiceStudio](https://github.com/debpalash/VoiceStudio/tree/36862c1157a25db7f7b885efba50a072ddf70e45) | `36862c1157a2` | +11 commits | 3296 |
| [jamiepine/voicebox](https://github.com/jamiepine/voicebox/tree/8af7efe62fab8d33e2a5dfbedabaa45f68a5184f) | `8af7efe62fab` | +0 commits | 633 |
| [leemysw/yovoice](https://github.com/leemysw/yovoice/tree/c9d6e57876d24b35b860c129dc83b2e4b0088b54) | `c9d6e57876d2` | 首次固定 commit（此前仅记录 tree） | 333 |
| [xzf-thu/VoiceMem](https://github.com/xzf-thu/VoiceMem/tree/6cacb3c1e7fca2679f3bf95451f6b480efd9a783) | `6cacb3c1e7fc` | +0 commits | 176 |
| [sgl-project/sglang-omni](https://github.com/sgl-project/sglang-omni/tree/aac4b839b49958e95d50b31fcf4a461e36e1e0a9) | `aac4b839b499` | +24 commits | 3027 |

源码保存于 `~/.agent-reach/references/lingora/<owner>--<repo>/<完整提交 SHA>/`。这是参考源码快照，不是当前项目的运行时升级或 Git 合并。既有修改、模型、依赖 pin 和已验证安装包保持原状。

## 本次值得参考的变化

### VoiceStudio：11 个新提交集中于稳定性

- `backend/services/sidecar_install.py` 将 CosyVoice 安装修订由 `inference-imports-v2` 提升为 `security-floors-v3`，使已有安装能识别依赖要求变化并走修复。真正要借鉴的是“安装配方修订与修复”，不是看到 Python 环境目录存在就认为可用。
- `backend/services/settings_store.py` 将首次启动尚未创建 settings 表视为未保存设置，回退默认值；其他 SQLite 错误仍按故障处理。适合参考首次启动的状态分类，不应吞掉所有持久化异常。
- hydra-core、Mako、multidict、rustls 依赖调整；需按我们的实际依赖树分析，不能直接照搬对方锁文件。
- 模型下载、许可确认的首次使用提示改进，0.5.7 发布整理。
- `backend-supervise.test.ts` 为“模拟六小时后端繁忙”的测试增加 30 秒执行预算。**这是虚拟时间测试预算调整，不是新完成了六小时真实语音压力测试。**

证据：[安装修订](https://github.com/debpalash/VoiceStudio/blob/36862c1157a25db7f7b885efba50a072ddf70e45/backend/services/sidecar_install.py)、[首次设置读取](https://github.com/debpalash/VoiceStudio/blob/36862c1157a25db7f7b885efba50a072ddf70e45/backend/services/settings_store.py)。

### Yovoice：首次建立完整源码基线

此前样本检查保存的是 Git tree，不能直接拿它当 commit 比较。这次首次记录完整提交 `c9d6e57876d24b35b860c129dc83b2e4b0088b54`；不虚构“新增多少提交”。

- 最新合并涉及 Breeze TTS 2，模型目录新增对应 Q4/Q8/BF16 条目，单项 `engineMinimum=v0.9.1`。
- `internal/catalog/engine.json` 将推荐 audio.cpp 版本和最低兼容版本分别保存：推荐 `v0.9.1`，应用最低版本 `v0.7.4`。
- `internal/workbench/runtime_install.go` 分开判断后端是否一致、是否满足应用最低版本，以及所选模型的最低引擎版本。**不是所有模型都必须升级到推荐版本**；Breeze TTS 2 的较高要求也不能忽略。
- 我们当前 audio.cpp 目录仍固定 v0.7.4。本轮优先参考版本兼容检查；不把上游新模型直接标成我们的可用能力，也不自动下载数 GB 权重。

证据：[运行时检查](https://github.com/leemysw/yovoice/blob/c9d6e57876d24b35b860c129dc83b2e4b0088b54/internal/workbench/runtime_install.go)、[引擎版本](https://github.com/leemysw/yovoice/blob/c9d6e57876d24b35b860c129dc83b2e4b0088b54/internal/catalog/engine.json)、[逐模型目录](https://github.com/leemysw/yovoice/blob/c9d6e57876d24b35b860c129dc83b2e4b0088b54/internal/catalog/catalog.json)。

### SGLang Omni：主线 +24，Voxt 目录没有变化

比较基线是我们打包使用的 Voxt 1.16.0 对应源码 `5f3a4e25dc1292f2e565ad10b37357416a07813c`，不是“上次主线审查时间”。完整比较未截断，变更文件中没有 `Voxt/`。

- 未发送 `session.update` 的实时连接有独立初始化期限，默认 60 秒；在锁内转换到关闭状态，避免迟到初始化重新占用资源。
- 实时分段事件增加 `audio_end_ms`，对音频时间轴和端点测量有价值。
- 转写轮次独立 token 上限，避免与回复生成预算混用。
- 多项 CUDA、MPS、采样、双工基准与文档改动；其中不少属于 GPU 多模态服务，不是 macOS 原生听写后端。
- **本次不修改 Omni 二进制、模型哈希或 Voxt release pin**。以后升级应针对目标后端验证 ABI、取消、冷启动与真实语音质量，而不是跟随主线提交数。

证据：[连接超时](https://github.com/sgl-project/sglang-omni/blob/aac4b839b49958e95d50b31fcf4a461e36e1e0a9/sglang_omni/serve/realtime/runtime.py)、[实时事件](https://github.com/sgl-project/sglang-omni/blob/aac4b839b49958e95d50b31fcf4a461e36e1e0a9/sglang_omni/serve/realtime/events.py)。

### Voicebox、VoiceMem：确认没有新增提交

Voicebox 相对 10 月 12 日审查、VoiceMem 相对 10 月 7 日审查，HEAD 均未变化。此前已经识别的异步取消、WAV/PCM 转换、播放时间线和记忆写入完成状态仍有效。本次将二者完整源码快照保存，便于后续逐项核对；未把“没有新提交”描述为新功能。

## 对我们接下来的收敛顺序

1. 任务级就绪检查：所选引擎、音色、后端、最低运行时版本一致后才能提交；“有程序”“有模型”“推理通过”分开。
2. 安装修复：下载完整性之外，记录安装配方版本；升级失败保留已验证运行时，避免直接覆盖。
3. 连接与执行期限：初始化超时、推理超时、播放完成分别管理；验证迟到事件与取消后的资源释放。
4. 用已有真实语音回归场景验收每一次实际移植。当前不增加默认模型或独立产品页面。

这些是本次源码核对后的优先项，不是已全部实现的功能。

## 同步方式与边界

```sh
python3 scripts/sync-reference-sources.py
```

- 仓库范围与首次比较基线在 `config/reference-sources.json`；之后以最新清单里的 commit 为同步基线。
- GitHub CLI 读取 HEAD/比较/完整树，固定 SHA 的官方 codeload 源码归档下载到临时目录，逐文件验证后原子发布到参考缓存。
- 已有同 SHA 快照如被本地修改，报错保留，不覆盖。任何仓库失败时不替换总清单；其他已下载的版本快照可留待下一次核验。
- 保存普通文件；不跟随软链接，不递归下载子模块，不解析 Git LFS 权重。VoiceStudio 的 `omnivoice-gallery` 子模块未展开；Omni 的 `CLAUDE.md` 软链接未展开。缺项明确记录在清单里，不能将其称为递归完整 Git checkout。
- 不执行上游脚本，不安装依赖或模型。此次验证是源码一致性验证，不是五个项目的推理或 GUI 回归。
- 本轮只改维护脚本、参考配置和文档；没有应用运行逻辑变更，所以无需重新生成安装包。

最终 HEAD 复核及清单校验记录：[verification.json](../../output/qa/2026-10-13/reference-sync/verification.json)。
