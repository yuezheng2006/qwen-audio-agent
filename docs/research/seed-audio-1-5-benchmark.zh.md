# Seed Audio 1.5 自动化评测记录

## 公开评测参考

Seed 团队发布的 Seed Audio 1.5 评测覆盖文字、音频和视频参考生成、视频翻配、多轨分离与时间戳控制，并称 13 种优先语言相较 Seed Audio 1.0 有提升。其可用率、偏好分和自然度结果来自厂商主观评测，公开页面没有提供可直接复现的样本集或评分明细，因此不能视为独立复现结果。

社区实测集中在广告/广播剧的对白、音乐和音效混合生成，参考视频/音频生成、多语种翻配、多轨分离和时间戳安排。社区听感结论是案例级主观判断，不能直接合并成通用自动分数。

## 本项目可重复用例

`shared/seed-audio-benchmarks.mjs` 固定了三个短提示词，覆盖：

1. 中文对白、配乐和音效的指令遵循。
2. 英语对白与环境声的多语言生成。
3. 带时间戳的对白和转场音效控制。

自动指标记录 HTTP/API 成功状态、请求耗时、返回音轨数量、文件字节数、WAV 容器/采样率/声道/时长、服务端 usage 和输出文件 SHA-256。指标可验证请求与文件，不代表语义正确或听感质量。台词是否完整、音色自然度、混音平衡和时间戳偏差需试听检查。

运行器默认只列出用例，不发起请求：

```sh
npm run test:seed-audio-benchmark
```

确认额度后使用 `--live` 运行三次云端生成，音频与 `report.json` 写入新的输出目录：

```sh
node scripts/test/seed-audio-benchmark.mjs --live
```

GUI 中「字幕 / 配音 / Seed Audio 评测」页提供逐条运行和顺序运行全套用例。每个用例都会向火山方舟发送生成请求并消耗额度。

## 官方接口注意事项

Seed Audio 1.5 使用 `POST /api/v3/contents/generations`，同步返回结果；生成音频通过 `content.audios.url` 下载，链接有效期为 24 小时。本项目在服务端立即下载并保存到本机媒体输出目录。模型单次生成上限为 6 分钟，不适合实时对话。文生音频提示词必须包含具体台词，暂不支持纯音乐生成。

## 来源

- [Seed Audio 1.5 官方发布与评测](https://seed.bytedance.com/en/blog/introducing-seed-audio-1-5-audio-creation-for-professional-production)
- [火山方舟 Seed Audio 1.5 教程与 API 示例](https://console.volcengine.com/ark/region:cn-beijing/docs/seed-audio-1-5)
- [Seed Audio 1.5 社区实测：看画配音、多轨分离与法语翻配](https://www.arcloop.ai/handbook/zh-CN/seed-audio-1-5-review)
- [Seed Audio 1.5 中文体验：视频译配、参考配音与多轨分离](https://ainrk.com/article/article-31806)
