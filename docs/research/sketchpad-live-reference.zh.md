# Sketchpad Live 参考分析

> 官方仓库：[dy-ma/sketchpad-live](https://github.com/dy-ma/sketchpad-live)  
> 记录日期：2026-09-15  
> 核验：README 与源码（16 个文件，11 次提交）；不作为聆界运行时依赖。

## 它是什么

最小的 Next.js + tldraw POC：全双工语音画布。浏览器通过 `POST /api/session` 与 GPT-Live 建 WebRTC；画布工作走 client delegation，把转写、视口 PNG 和结构化 shapes 交给 `POST /api/agent`。推理模型流式 Structured Outputs，每条动作立刻画上画布。

这是白板 POC。聆界不要做成第三个工作室页签。要借的是会话怎么开始、怎么改世界、怎么停表。
Sketchpad 是**语音改世界**落地原型：核心必须让换一套世界就能做出同类应用，见 [落地场景](../architecture/landing-scenarios.zh.md)。

## 落地法（按源码）

```text
Start Live
  → 服务端用 OPENAI_API_KEY 换 SDP（密钥不进浏览器，store: false）
  → GPT-Live 只负责声线与对话；禁止说「我去问画布」；确认前不许宣称改成功
要改世界
  → 浏览器组证据包：最近转写 + 视口 PNG + tldraw shapes
  → /api/agent 流式 NDJSON，create/update/delete 立刻 apply，一个 undo 点
  → 可选再截一张图修补绑定；修补失败不回滚第一轮
  → session.commentary.append：「Canvas operation confirmed: N created…」
End session 或空闲 60s
  → session.close；15s 内收摊；停的是 Live 连接和按时长计费，不是静音
```

控件拆开：Mute 关输入；按住 M 是临时 PTT，松手仍静音；End session 才停计费。静音确认失败时，本地轨道仍然关掉，并如实显示确认失败。

契约先于 UI：`lib/canvas-contract.ts` 钉死动作、颜色、shape 枚举。看得见的 note 是正文，口播 say 只是建议稿，允许转述。翻页靠按钮或明确口令，不用音频时间戳去猜。

## 对照聆界

| Sketchpad | 聆界 | 缺口 |
| --- | --- | --- |
| Start / End / 60s idle | LiveAvatar 点击才建、关页释放、无听/说空闲停表、失败回退 | PTT 与独立挂断仍在参考 Web 客户端之外 |
| 先落地、后开口 | 演示目录已写「记住了」不能当验收 | 语音路径仍可能先说成功 |
| 证据包 | `visual-observation-policy` 已有开观察、隔帧 | 还不是改世界的标准输入 |
| 流式 mutation | 级联 PCM、`audio.done`、打断清队列 | 数字人不要等整句再切输出 |
| 一张脸、两台引擎 | Voice Agent 说话 + Local AI Agent 干活 | 对用户永远第一人称 |
| Mute / PTT / End | 麦克风开关与数字人按钮 | 不要一个开关同时停麦、停计费、拆房间 |

## 不直接引入

- tldraw 白板、Teach Mode 课程卡、GPT-Live / OpenAI 锁死；
- 把 Orb 和数字人合成第三个 Agent；
- 用 Next.js 替换本机 Gateway。

## 对聆界的落地（三刀）

1. **数字人会话信封**：开启、打断静音、关页释放、空闲/失败回退；按钮旁写按会话计费、口型不同步。
2. **确认后才说做成了**：记忆 PATCH、`avatar.ready` 成功后才许口播确认。
3. **控件拆开**：麦克风静音 ≠ 结束数字人 ≠ 结束语音会话。

验收命令见 [LiveAvatar 配置](../configuration/liveavatar.zh.md)。自动测试不消耗云端额度；真实联调仍要看首次发声、连续打断、关页释放和空闲停表。

## 参考来源

- [README](https://github.com/dy-ma/sketchpad-live/blob/main/README.md)：Start Live、End session、client delegation。
- [lib/canvas-contract.ts](https://github.com/dy-ma/sketchpad-live/blob/main/lib/canvas-contract.ts)：动作契约。
- [app/api/session/route.ts](https://github.com/dy-ma/sketchpad-live/blob/main/app/api/session/route.ts)：SDP、`delegation: { type: 'client' }`、`store: false`。
- [app/api/agent/route.ts](https://github.com/dy-ma/sketchpad-live/blob/main/app/api/agent/route.ts)：流式 Structured Outputs。
- [app/components/LiveCanvas.tsx](https://github.com/dy-ma/sketchpad-live/blob/main/app/components/LiveCanvas.tsx)：apply、确认、idle、PTT。
