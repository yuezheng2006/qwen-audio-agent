# VoiceMem 最新提交核对（2026-10-07）

仓库：https://github.com/xzf-thu/VoiceMem
本次 GitHub API 查询 main HEAD：`6cacb3c1e7fca2679f3bf95451f6b480efd9a783`。
提交时间：2026-09-14 06:01:07 UTC（北京时间 14:01:07）；标题：`Add files via upload`。

## 两个基线不要混淆

| 基线 | 与当前 HEAD 的差异 |
| --- | --- |
| 9 月研究记录 `a450911fc8cbb44c46d810aace2f3288bad287e4` | 落后 1 个提交，仅 `assets/wechat.png`，无代码更新 |
| `examples/voicemem/sidecar/requirements.txt` 固定版本 `0472c4183baa799ce1d4813fb8b37a78674497d9` | 落后 3 个提交，包含两项代码更新与上述图片更新 |

[研究基线比较](https://github.com/xzf-thu/VoiceMem/compare/a450911fc8cbb44c46d810aace2f3288bad287e4...6cacb3c1e7fca2679f3bf95451f6b480efd9a783)
[依赖基线比较](https://github.com/xzf-thu/VoiceMem/compare/0472c4183baa799ce1d4813fb8b37a78674497d9...6cacb3c1e7fca2679f3bf95451f6b480efd9a783)

## 相对安装基线的代码更新

- `6c085d41`：Improve barge-in latency and session context。
- `a450911f`：Track interrupted context by playback timeline。
- 主要涉及 `web/run.py`、`web/audio_timeline.py`、PCM worklet、`web/session_context.py`，以及 `voicemem/audio_timing.py`、`tts.py`、`orchestrator.py`。
- TTS 可选返回 `TimedAudioChunk` / `TextTimestamp`，保留纯 bytes 后端兼容。时间坐标使用音频样本与文本 code point 范围。
- `Ingest` 新增 `on_complete` 回调与 `persistent_memory_created` 结果；后台入库失败也通过回调报告。
- `SessionBuffer` 按 session + Memory Space 保留尚未形成持久记忆的对话，写入成功后移出临时上下文。

## 对本项目的参考结论

1. **播放进度决定回复历史。** 我们已有 `conversation.playback` 与 `playbackHistory` 路径，优先检查终止、断线、迟到回执和跨轮次隔离，避免重复建设播放器。上游没有对齐时会按比例/语速推算 heard_text，不能把这种降级当作精确已听文本。
2. **记忆写入的完成状态需要明确。** 可参考 `on_complete` 区分处理中、成功、失败与未产生持久记忆；临时上下文仍须限定轮数/token、TTL。上游 SessionBuffer 限制单段文本长度，但未限制会话轮数，不宜直接照搬。
3. **保留现有 Provider 边界。** 当前 Node Provider 已有 owner 隔离、可选音频观察、后台整理与并发检索降级；9 月旧研究中的“仅检索桥”描述不能当成当前项目状态。新增能力应通过外部 Python Sidecar 接入，不把演示 Web 服务整体搬入 Gateway。

## 获取与验证

通过 GitHub API 获取两个基线的提交差异，并用 ghgrab 下载固定 SHA 的 `stream.py`、`memory_api.py` 和 `pyproject.toml`；补取播放时间线与会话上下文源文件。临时参考文件位于 `/tmp/voicemem-reference-20261007/`。

运行上游固定 SHA 的 `tests/test_session_context.py`：2 项通过（持久化后移除临时轮次；未提交轮次保留与会话/空间隔离）。这是轻量源码测试，不是完整模型、音频或 sidecar 兼容验收。

本次仅新增核对记录，不修改依赖 pin、不安装模型、不将上游代码并入本仓库。后续升级依赖应先在隔离环境验证 sidecar 的构造参数、classify/search/ingest 返回协议及音频路径，再更新 pin。包清单版本为 0.2.3，不能与 README 新闻区的 v0.0.2 或 PyPI 最新版本混为一谈。
