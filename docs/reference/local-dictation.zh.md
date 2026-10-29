# 本地专业语音输入：第一个完整场景

入口：客户端「音频转录」中的「专业语音输入」。

1. 选择「原样转写」「术语纠正」或「表达整理」。
2. 点击开始录音，结束后自动识别；也可导入 WAV / WebM / MP3 / M4A / OGG。
3. 查看结果，直接编辑或复制。展开原始转写可查看术语变化、恢复原文。
4. 修改词典或模式后，可以用同一段录音重新处理。

本场景限制 2 分钟、16 MB，适用于简体中文及夹杂英文术语的短输入。
现已优先使用 SGLang Omni 原生 MLX + Qwen3-ASR 0.6B 4bit；保留 MLX Whisper 作为兼容后端。

## 本地处理边界

识别在 Gateway 所在电脑运行，FFmpeg 将录音规范为 16 kHz 单声道 WAV。
Omni 原生服务仅监听 127.0.0.1 随机端口，只加载本地模型；识别无需 Python。
兼容 Whisper 后端设置 `HF_HUB_OFFLINE=1`、`TRANSFORMERS_OFFLINE=1`。不会自动改用云端识别。
原生进程按需启动，空闲 60 秒释放；取消请求、关闭 Gateway 时清理，父进程退出后 stdin EOF 也会关闭子进程。
可选润色固定调用 `http://127.0.0.1:11434/api/chat`，不调用工具。
如果客户端连接远程 Gateway，音频会发送到该 Gateway；“本地”指服务端所在电脑。
临时音频在成功、失败或取消后删除，页面关闭不自动保存录音和文稿。
仅用户明确点击保存的词典与表达偏好保存在当前浏览器 localStorage。

## 环境与配置

当前固定版本的原生运行时需要 Apple Silicon Mac、macOS 26.2+、FFmpeg。安装：

```sh
node scripts/install-omni-asr.mjs
# 网络无法直连 Hugging Face 时可明确选择镜像，仍逐文件验证同一固定 SHA-256：
HF_ENDPOINT=https://hf-mirror.com node scripts/install-omni-asr.mjs
```

安装只提取官方发布包中的原生 ASR 程序、依赖库及 Metal kernels，不安装 Voxt.app。
模型、二进制的固定版本和校验值见 `config/omni-asr-manifest.json`。
默认 `DICTATION_ASR_PROVIDER=auto` 优先选择安装完整的 Omni；缺少 Omni 时尝试 Whisper。
显式设置 `omni` 后缺少模型会报错，不会悄悄切换。

兼容后端需要 MLX Whisper、FFmpeg 和完整缓存。
默认依次检查 `whisper-large-v3-turbo`、`whisper-tiny-mlx`、`whisper-tiny` 的 Hugging Face 缓存；
外置盘缺失、断开的符号链接不算完整模型。tiny 在界面明确标记为轻量模型、需要校对。
可指定：

```sh
DICTATION_ASR_PROVIDER=auto # 可设 omni 或 mlx-whisper
# 可选：DICTATION_OMNI_BINARY=/absolute/path/qwen3_asr_server
# 可选：DICTATION_OMNI_MODEL_PATH=/absolute/path/qwen3-asr-model
MLX_WHISPER_BIN=/absolute/path/mlx_whisper
DICTATION_ASR_MODEL_PATH=/absolute/path/to/mlx-whisper-model
DICTATION_LLM_MODEL=qwen3:0.6b
```

没有本地润色模型时，可运行 `ollama pull qwen3:0.6b` 后重新检查环境。
更改环境配置后重启 Gateway。历史 `DICTATION_ASR_MODEL_PATH` 在未指定 provider 时继续选择 Whisper。
打包脚本在构建机安装完整 Omni 时，校验并内置原生运行时、模型、FFmpeg 和许可说明。
该识别链路无需另装 Python；Ollama 及润色模型仍需单独安装。未安装 Omni 的构建机不会生成含 Omni 的包。

## 词典与润色

每行格式：`标准拼写 = 别名一, 别名二`，最多 32 条。
术语模式把标准词送入 Omni context prompt（兼容后端为 Whisper initial prompt），再进行确定性别名替换；
不会推测一个未知错词对应哪个术语。原样模式不注入词典、不改写。
词典冲突、过短别名会报错；英文单词边界避免把 RAG 替换进 fragment 等词内。

表达整理使用本地 LLM。保留原始转写和确定性纠正结果；模型不可用、超时、
输出为空、改变数字、遗漏否定表达或保留内容不足时回退到纠正结果，并明确说明原因。
数字和否定词检查不能保证语义不变，润色后的否定、事实与术语仍需要用户校对。

## 验证范围

- 单元及 HTTP 测试：词典边界、冲突、原文保留、离线参数、润色失败、数字变化、
  并发限制、取消时清理临时音频，以及 multipart 上传。
- 浏览器测试：导入、编辑、原文恢复、失败后重试、偏好保存；录音 API 用测试替身验证
  停止后提交和离开页面释放麦克风；检查 390 px 窄屏。
- 实际 Gateway HTTP 和实际 MLX Whisper 已使用本机合成中文音频跑通；这不是麦克风真人录音准确率评测。
- 当前外置盘大模型不可用，实测使用 tiny：普通中文样本约 1.8 秒，工程术语样本约 2.1 秒。
  工程样本保留了部分术语和版本号，也存在漏词、错字；未宣称达到专业听写准确率要求。

证据：`output/qa/2026-10-12/dictation/`。

真实轻量 LLM 初测曾遗漏“不要删除原始录音”，因此增加了否定表达一致性检查，并用该样本复测。

最终验证：14 项后端测试通过，Chrome 完整场景及旧转录回归通过，WebKit 场景通过。
已安装 Ollama `qwen3:0.6b` 并通过实际 Gateway 完成本地 ASR → 本地润色；
普通中文样本约 2 秒，使用示例约束后能够整理标点并保留原文内容。
工程样本继续保留版本号与否定表达；这不意味着修复了 tiny 模型的识别错误。
数字、否定词与字符保留率都是保守检查，不能证明改写语义完全一致。

macOS 包使用本地 ad-hoc 签名，未 Apple 公证。DMG 自动布局失败后，使用已签名应用
生成标准拖入 Applications 的镜像，并验证完整性。


## 2026-10-12 原生迁移实测

同一段 Tingting 系统合成的工程术语录音（非真人准确率基准）：
- 原生进程首次实测启动约 0.33 秒，首次请求 3.16 秒，重复请求 0.17 秒。
- 接入 Gateway 后（系统已预热），首请求约 0.55 秒，重复请求 0.20 秒，含音频转换和术语替换。
- 随后从真实浏览器界面导入同一录音并调用实际 Gateway，两次识别耗时约 15.8 秒、21.5 秒（后一次与构建任务并行）；冷启动与机器负载波动明显，0.20 秒不能作为固定延迟承诺。
- 正确识别 MLX、Qwen、Ollama、三点五和“不要删除原始录音”；RAG 错听为 wf，不能宣称专业词全对。
- 本地 Qwen3:0.6b 润色约 12.5 秒，触发否定表达保护，界面保留完整的 ASR + 术语纠正结果并提示原因。
- 与旧 tiny Whisper 比较同时更换了模型和执行后端，结果不能归因于原生运行时单独带来的提升。

复现证据：`output/qa/2026-10-12/omni-migration/`；原生单元/路由回归共 21 项通过。
兼容性回退：设置 `DICTATION_ASR_PROVIDER=mlx-whisper` 并重启 Gateway。
致谢和第三方许可见 `config/licenses/Omni-ASR-NOTICES.md`。

最终包内隔离测试：使用空白用户模型目录、只含包内工具与系统工具的 PATH，在 `/tmp` 运行包内 Node、FFmpeg、原生 ASR 及内置模型；识别成功，耗时约 1.14 秒。
窄屏截图检查发现全局 header 高度造成重叠，已通过组件局部样式修复，并添加标题与控件不重叠的布局断言。
