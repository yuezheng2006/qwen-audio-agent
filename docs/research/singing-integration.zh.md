# 歌曲工作室：在线优先与本地可选能力

核验日期：2026-09-08。歌曲工作室新增在线原创歌曲服务 MiniMax Music 与 Mureka；ACE-Step 1.5 本地生成、Seed-VC 歌声转换保留为可选扩展。用户已暂停本地歌曲模型安装，本轮不安装程序、下载权重或触发付费生成。

## 当前使用路线

在全局设置配置在线歌曲服务，再到歌曲工作室选择服务、填写风格与歌词并主动生成。首页歌曲卡汇总 `minimax-music`、`mureka`、`ace-step`、`seed-vc`：其中任一项已配置即可显示“已配置”，不要求本地歌曲模型存在。

在线歌曲状态的 `location` 为 `cloud`；`configured` 只代表密钥存在，不代表账号、额度、区域或模型已经验证。首页不请求生成、不做付费探测，也不显示“生成已验证”。本地能力缺失属于可选项，不阻止使用在线服务。

## 在线服务配置与账号边界

全局设置使用这些字段，不将密钥写入歌曲请求或首页状态：

```dotenv
MINIMAX_API_KEY=your-minimax-key
MUREKA_API_KEY=your-mureka-key
SINGING_MINIMAX_REGION=global
SINGING_MUREKA_REGION=global
```

区域支持 `global` / `china`，空值默认 `global`；MiniMax 复用已有语音服务密钥字段。密钥必须与账号区域匹配，配置保存并不证明具备歌曲 API 权限。

**MiniMax 国际站存在新用户限制。** [官方音乐 API 当前文档](https://platform.minimax.io/docs/api-reference/music-generation)顶部公告说明：自 2026-08-20 起，不再向新用户开放付费音乐及歌词 API，既有付费用户可继续；免费音乐 API 将停止。2026-09-08 核验的实时文档模型列表包含 `music-3.0`，搜索引擎缓存仍可能显示旧模型，因此不能把持有任意 MiniMax Key 等同于可生成歌曲。此公告针对所核验的国际站文档，不擅自推断中国站账号规则。

### 在线实现契约

- MiniMax：固定 `music-3.0`；国际站 `api.minimax.io`，中国站 `api.minimax.cn`。模型可列出不代表新账号可获准使用。
- Mureka：`model:auto`；国际站 `api.mureka.ai`，中国站 `api.mureka.cn`。默认生成 1 个候选，用户可通过 `n` 显式选择 1–3 个；保留全部返回候选，而不是静默丢弃后面的结果。
- 在线结果使用 MP3 和对应 MIME/扩展名，本地 ACE-Step / Seed-VC 仍为 WAV。任务返回 `outputs[]` 时，使用输出索引下载相应候选。
- 两种在线服务取消只停止 Gateway 的等待与下载，不保证供应商停止计算或退款；不会自动重试生成 POST，以免重复付费。

## 本地可选扩展（安装已暂停）

以下保留既有技术说明，供未来明确恢复本地安装时使用；不是当前在线歌曲流程的前置条件。

### ACE-Step 1.5

按[官方 README](https://github.com/ace-step/ACE-Step-1.5)安装其独立环境（官方提供 `uv sync`）。macOS 使用官方 `start_api_server_macos.sh`，Linux 使用 `start_api_server.sh`；这些安装/启动过程可能下载模型，应由用户自行执行。API 通常监听 8001，与 Gradio 的 7860 不同。API 是单 worker 队列，不应自行增加多个 worker。

在聆界全局设置配置：

```dotenv
SINGING_ACE_URL=http://127.0.0.1:8001
# 如果 ACE 服务启用了 ACESTEP_API_KEY，填入对应密钥：
SINGING_ACE_API_KEY=your-local-api-key
```

支持 `http://localhost:端口`、`http://127.0.0.1:端口`、`http://[::1]:端口`，不支持 HTTPS、远程主机、账号密码 URL、路径前缀或查询参数。保存设置不自动重启。按全局设置指示显式重启 Gateway 后生效。

实现使用[官方 API 契约](https://github.com/ace-step/ACE-Step-1.5/blob/main/.claude/skills/acestep/api-reference.md)：

1. `POST /release_task`，提交 `prompt`、`lyrics`、`audio_duration`、`batch_size:1`、`audio_format:"wav"`、`thinking:false`。
2. `POST /query_result`，请求 `{"task_id_list":["任务编号"]}`。状态 0 为等待，1 为成功，2 为失败。
3. 解析成功结果中的 JSON 字符串数组，仅下载同一服务的 `/v1/audio?path=...`；禁止重定向和外域地址。

不自动扩写歌词；纯伴奏可使用 `[inst]`。官方此 API 没有本接入已核实的取消接口，所以取消只停止 Gateway 的等待与下载，ACE-Step 可能继续计算。不会伪称已中止模型任务。

### Seed-VC

在独立 Python 环境按[官方安装说明](https://github.com/Plachtaa/seed-vc)安装依赖，准备 `inference.py`、F0 条件歌声模型 checkpoint 与匹配 YAML。填写真实绝对文件路径：

```dotenv
SINGING_SEED_PYTHON=/absolute/seed-vc/.venv/bin/python
SINGING_SEED_SCRIPT=/absolute/seed-vc/inference.py
SINGING_SEED_CHECKPOINT=/absolute/models/f0-checkpoint.pth
SINGING_SEED_CONFIG=/absolute/seed-vc/configs/presets/config_dit_mel_seed_uvit_whisper_base_f0_44k.yml
```

**只有主 checkpoint 并不够。** [官方 inference.py](https://github.com/Plachtaa/seed-vc/blob/main/inference.py)还加载 F0 提取器 RMVPE、CAMPPlus，以及 YAML 指定的声码器（如 BigVGAN）与语音编码器（如 Whisper）；其他 YAML 可能依赖 HIFT/Vocos 等。必须提前在该 Python 环境及其 Hugging Face 缓存中准备对应资源。版本、配置与权重必须匹配。

聆界启动子进程时设置 `HF_HUB_OFFLINE=1` 和 `TRANSFORMERS_OFFLINE=1`，不会替用户下载缺失资源；这些是库的离线配置，不是操作系统网络沙箱。缺依赖会明确失败。安装检测仅确认四个路径存在且 Python 可执行，不执行登录、加载模型或声称 GPU 已可用。

固定 CLI 形态：

```text
python inference.py --source <上传的源歌声> --target <上传的参考声音>
  --output <独立任务目录> --checkpoint <配置值> --config <配置值>
  --f0-condition True --auto-f0-adjust False --semi-tone-shift 0
  --diffusion-steps 30 --length-adjust 1.0 --inference-cfg-rate 0.7
```

使用参数数组启动，不经过 shell。变调允许 -12 至 12 的整数。POSIX 下启动独立进程组，取消先 TERM 再 KILL；Windows 终止直接子进程，未验证其进程树清理。输出必须是任务目录内非符号链接的唯一 WAV，最大 128 MiB。

歌声转换不是重新作曲，也没有自动人声分离、伴奏混音或歌词对齐。建议源素材为干净歌声，参考声音为本人或已获许可素材；此接入未提供真人示例或名人音色。

## 聆界 HTTP 契约

所有路由继承 Gateway 身份鉴权。上传资源和任务按 owner 隔离，跨 owner 返回 404。

| 路由 | 请求 / 响应 |
|---|---|
| `GET /api/singing/capabilities` | `providers[]`，包含 id、mode、location、configured、available、reason；在线 id 为 minimax-music / mureka |
| `POST /api/singing/assets` | 二进制音频，`Content-Type: application/octet-stream` 与 `X-Media-Filename`；返回 `asset_id` |
| `POST /api/singing/jobs` | 生成：`{mode:"generate",provider,prompt,lyrics,duration}`，在线 provider 为 minimax-music / mureka；转换：`{mode:"convert",source_asset_id,reference_asset_id,semitone_shift}`；202 `{job}` |
| `GET /api/singing/jobs/:id` | `{job}`，status 为 queued/running/completed/failed/cancelled |
| `POST /api/singing/jobs/:id/cancel` | `{job}`，在线及 ACE 取消附实际边界说明 |
| `GET /api/singing/jobs/:id/output` | 完成后的音频，在线 MP3 / 本地 WAV；`?index=N&download=1` 下载指定候选 |

本地 ACE 生成时长 5–180 秒，默认 30 秒；在线服务不承诺服从该时长参数。风格不超过 2000 字符，歌词不超过 10000 字符。上传非空 WAV/MP3/FLAC/M4A/OGG，最大 64 MiB。请求只接受服务器颁发的 asset_id，不接受客户端传入文件路径。每 owner 同时最多一个任务，超时 20 分钟。错误为 `{error:字符串}`；未配置 503、参数错误 400、忙碌/输出未完成 409。

`configured` 仅代表配置/文件检查通过；`available:false` 表示没有在状态请求中运行模型验证，并不意味着已经证明引擎损坏。当前 UI 应显示“已配置，可尝试”，不能显示“模型已加载”。提交后的真实成功结果才是当次可运行证据。

任务索引和上传资源索引当前只存于本次 Gateway 内存，重启后不能恢复查询；磁盘文件保留，不自动列出或删除。尚未提供持久任务恢复、自动资产清理、完整进度百分比。

## 已验证与未验证

`server/test/singing-integration.test.mjs` 覆盖真实 HTTP 路由、模拟官方 ACE 提交/查询/下载协议、owner 隔离、上传路径边界、取消、下载响应头、真实子进程 CLI 参数与终止，以及配置状态和下载大小限制。CLI 的测试进程是 Node fixture，不是 Seed-VC 推理。

ACE JSON 响应最多 2 MiB、音频最多 128 MiB；同时检查 Content-Length 与实际流字节数，超限会中止读取。无效协议或与声明格式不符的结果失败；在线结果应按 MP3 验证，不能套用 WAV 扩展名。

未验证：真实 GPU/MLX 性能、全部辅助权重缓存、音质、旋律/歌词符合度、中文歌唱清晰度、真人音色相似度、生产安装的各版本兼容性。单元与集成通过不等于真实歌曲质量验收。
