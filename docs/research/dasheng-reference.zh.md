# 大声读（dasheng）参考分析

> 官方仓库：[wquguru/dasheng](https://github.com/wquguru/dasheng)
> 记录日期：2026-09-21
> 核验：README、`docs/deploy-r2t2.md`、`lib/{align,score,r2t2-protocol,jev}.js`（gh，创建于 2026-09-20，0 star，无许可证）。不作为聆界运行时依赖。

## 它是什么

大声读（ReadAloud）是一个本机优先的英文朗读评分 App：对着屏幕念一段英文，念完就知道哪个词念错了。口号是用开源实时 ASR 加开源判词模型，平替「英语流利说」那一类跟读打分，而且可以整套跑在自己的 NVIDIA 卡上。

它不是 Voice Agent，也不是语言课产品。链路是：

```text
麦克风 → R2T2（流式转写，只增不改 + 时间戳） → 对齐 → Jev（封闭问题判决） → 本机算术 → 划线 + 总分
```

产品形态是 Next.js 16 单页：待读 → 朗读中 → 判词中 → 读完（总分钮 → 明细面板）。`ASR_PROVIDER=mock` 不碰麦克风，也能按 160ms 节奏吐词并预埋三类错误，把整条判分链路跑通。

聆界是 Voice Agent + Local AI Agent，不是跟读 App。只借「真流式 ASR 的稳定前缀」和「封闭判决与算术分工」，不借课程、打分壳、Next.js 应用。

## 两个模型，各干各的

### R2T2 负责听

[Confucius4-R2T2](https://huggingface.co/netease-youdao/Confucius4-R2T2) 是网易有道基于 Qwen3-ASR 微调的真流式 ASR（约 2B）。仓库强调两件事：

- **160ms 步长**往外吐词（`lib/r2t2-protocol.js` 写死 `CHUNK_MS = 160`，16 kHz PCM16）。
- **stable prefix**：已经提交的文本只增不改。传统流式 ASR 会把 `I want to book` 改成 `I want to look` 再改回来——给人看字幕还行，下游若接了另一个模型，它就得跟着反复撤销自己刚做的判断。

正因为有这一层，屏幕上划过的线不会闪，判过的分不用重判，漏读多读也能直接拿识别结果算。

同模型仓已在 2026-09-16 记过：权重走 NetEase Model Use License，商用要单独看。代码 Apache 2.0。Mac 跑不了：`infer_mode` 绑死 vLLM / CUDA，12GB Ampere 以上够用。

### Jev 负责判

[Jev 1.13](https://zenmux.ai/typesafe/jev-1.13) 只在事先声明的空间里回答：是否（`noul`）、选一个（`choice`）、1–5 打分（`score`），并给概率。大声读只问它文本层面的事：

| 评什么 | 谁算 |
| --- | --- |
| 读对没读对（逐词「是不是同一个词」） | Jev `noul` + 概率 |
| 错误属于哪一类（替换 / ASR 拼写变体 / 自我纠正） | Jev `choice` |
| 听到的还是不是同一句话 | Jev `score`（1–5 级） |
| 漏读、多读、完整度 | 对齐，算术 |
| 语速与停顿 | R2T2 时间戳，算术 |
| 总分 | 本机加权（`WEIGHTS`：正确 0.45 / 完整 0.25 / 语速 0.15 / 意思 0.15） |
| **发音、重音、口音** | **不出分** — Jev 只读文本，判不了声学 |

对齐（`lib/align.js`）先用规范化词的 LCS 挑出对不上的那几个词，只有它们值得问模型；一次最多 24 题，超了分批。选 Jev 的理由是快：一次判决几十到几百毫秒。

Jev 走 ZenMux System One（`/api/v1/systemone`），不是 `chat/completions`。环境变量刻意叫 `JEV_API_KEY`，避免机器上别的 `ZENMUX_API_KEY` 盖掉 `.env.local`。

## 值得借鉴

### 1. 把「已提交文本只增不改」当成下游契约，而不是字幕体验

stable prefix 的真正价值不是 UI 不闪，而是下游分类器、对齐器和打分器可以一次性消费 token，不用做假设回滚。聆界 cascade 若继续接流式 STT，应把 append-only 写成 adapter 契约：partial 可以变，committed 不能改。适合直播字幕、同传、跟读打分；不适合把所有 STT 都换成 R2T2。

### 2. 模型只做封闭问题，其余留在本机

「是不是同一个词 / 错法属于哪一类 / 整段意思有没有走样」给 Jev；漏读多读、语速停顿、总分全是算术。这比把整段录音丢给开放 LLM 打分更可控、更便宜、也更好测。聆界里同类判断（路由、验收、纠错类别）可以沿用这套分工，不要用对话模型冒充分类器。

### 3. 诚实写出评不了什么

README 把发音、重音、口音单独划掉，并说明要评得另接音素级模型。这和 Mural 的「回忆条不是证书」同类：能力边界写进用户能看见的地方。跟读功能若做，不能把文本匹配包装成「口语评分」。

### 4. mock ASR 按真实节奏预埋错误

`ASR_PROVIDER=mock` 按 160ms 吐词并预埋替换 / 拼写变体 / 自我纠正，单测不联网。这比录一段真人音频更适合钉死对齐和打分。cascade / 练习型客户端的契约测可以学这个，不要用「整段一次性 transcript」假装流式。

### 5. 线上中继和自部署是两种方言，协议层要统一

`lib/r2t2-protocol.js` 把有道 demo 中继（完整前缀、NAS2 头、30 秒上限）和仓库 Sanic 服务（增量、裸 PCM、secret_key、无时长上限）收成同一形状：上层永远看到「到此为止的完整前缀」。自部署收尾还要补 0.5s 静音，否则最后一个词出不来。新 STT adapter 应在协议层抹平方言，不要让 UI 知道。

### 6. 不要把原文塞进 ASR prompt

`R2T2_SYSTEM_PROMPT` 若塞进待读原文，LLM 解码器会把念错的词改回去，分就假了。跟读、校对、听写这类「要看见真实错误」的路径，热词 / 上下文 prompt 是污染，不是增强。

## 不直接引入

- **语言课 / 跟读产品壳。** 聆界不是英语流利说。课程、段落库、总分面板不属于 Gateway。
- **把默认 cascade STT 换成 R2T2。** 本仓默认仍是 DashScope 流式 ASR。R2T2 已作为独立 STT adapter 接入：真流式、不回改。不改 gateway，也不自动切换默认引擎。
- **在 Mac 上假装能跑 R2T2。** 自部署绑 CUDA + vLLM。Apple Silicon 不是这条路径。
- **把 Jev 当发音评测或开放对话模型。** 它不能听音频，也不能写长文。
- **照搬 Next.js 单页和默认 `secret_key`。** 自部署服务默认绑 `0.0.0.0`、key 写死为 `test0102`，文档记录上线后很快出现外部探测。浏览器链路必须换 key、加鉴权、不要裸奔。
- **`language` 默认 `zhen`。** 客户端默认中英混合会让流式退化成整句：同一段音频前几十个 chunk 全空、最后一次性吐完，stable prefix 卖点没了。跟读必须显式传 `English` 或 `Chinese`。

## 对聆界的观察清单

1. 流式 STT adapter 已区分 committed 前缀（只增不改）与可变后缀；R2T2 只把 committed 交给 cascade `onPartial`。不是默认引擎。
2. 练习、跟读、纠错若做，做成薄客户端：客户端持有原文与划线，Gateway 只提供会话与 STT 事件。不在核心里做语言课。
3. 封闭判决（是否、选一、1–5）优先 Jev 或同等分类器；漏读多读和语速用对齐算术。不要把整段录音丢给对话 LLM 打分。
4. 任何「口语分」必须写明：文本匹配 ≠ 发音评测。
5. R2T2 本地部署坑（显存 0.4×12GB 起不来、transformers 版本夹缝、HTTP 反代打掉 WebSocket、浏览器 48k→16k 重采样与 librosa 分数不一致）记在 sidecar 文档，不要写进 Gateway。
6. 权重许可证与本仓 `fun-asr-realtime` 商用条款分开评估，不能因为「模型开源」就当可商用。

## 结论

dasheng 对聆界最有价值的参考，是 **stable prefix 流式 ASR + 封闭分类器 + 本机算术** 这条分工，而不是跟读 App 本身。它证明：一旦 committed 文本不再回改，下游才能直接算漏读多读和错读，而不必反复撤销。Jev 适合文本层的是否 / 类别 / 1–5，不适合声学。R2T2 已作为独立 cascade STT adapter 接入，仍不是默认引擎；Mac 不能作为该模型的部署目标。

## 参考来源

- [wquguru/dasheng](https://github.com/wquguru/dasheng)：产品定位、链路、mock 节奏、环境变量。
- [docs/deploy-r2t2.md](https://github.com/wquguru/dasheng/blob/main/docs/deploy-r2t2.md)：CUDA / vLLM、显存、`language`、密钥、浏览器采音差异。
- [lib/r2t2-protocol.js](https://github.com/wquguru/dasheng/blob/main/lib/r2t2-protocol.js)：relay / native 方言、160ms 帧、EOS、尾静音。
- [lib/align.js](https://github.com/wquguru/dasheng/blob/main/lib/align.js) / [lib/score.js](https://github.com/wquguru/dasheng/blob/main/lib/score.js)：LCS 对齐、Jev 问题构造、权重与诚实边界。
- [netease-youdao/Confucius4-R2T2](https://huggingface.co/netease-youdao/Confucius4-R2T2) · [GitHub](https://github.com/netease-youdao/Confucius4-R2T2)
- 既有备忘：记忆库 `决策/qwen-audio-agent-confucius-r2t2-2026-09`
