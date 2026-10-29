# 音色 = 人设（女娲 Skill）

切换 gallery 音色时，前台会以 Voice Profile 为唯一绑定来源，同时切换以下内容：

- 实际合成音色；
- `VOICE.md` 中的身份、表达方式与边界；
- `SKILL.md` 中的人物分析方法（只影响思考与表达方式，不能覆盖工具、安全、记忆和任务规则）；
- `memoryScopes` 指定的记忆范围：用户偏好（`user`）、长期事实（`memory`）和当前对话（`conversation`）。

未绑定人物的自定义音色使用 `generic` 人设和通用 Skill；旧配置没有声明 `memoryScopes` 时，兼容性默认允许以上三类记忆。

## 目录约定

```
personas/
  <id>/SKILL.md   # 女娲蒸馏全文（可查阅 / 后续进化）
  <id>/VOICE.md   # 语音 runtime 切片（优先注入 PROMPT）
  fengge.md       # 默认峰哥（非女娲产物）
  generic.md      # 未绑定名人时的中性搭档
```

## 人物来源

| id | 人物 | Skill 来源 |
|----|------|-----------|
| leijun | 雷军 | [nuwa-skills/leijun-skill](https://github.com/nuwa-skills/leijun-skill) |
| mayun | 马云 | [nuwa-skills/mayun-skill](https://github.com/nuwa-skills/mayun-skill) |
| luoyonghao | 罗永浩 | [BiscuitCoder/distilled-persona-hall](https://github.com/BiscuitCoder/distilled-persona-hall)（女娲格式） |
| baiyansong | 白岩松 | 女娲方法论快速档 |
| liuzhenyun | 刘震云 | 女娲方法论快速档 |
| maji | 马季 | 女娲方法论快速档 |
| shantianfang | 单田芳 | 女娲方法论快速档 |
| guodegang | 郭德纲 | 女娲方法论快速档 |
| zhaobenshan | 赵本山 | 女娲方法论快速档 |
| zhaolirong | 赵丽蓉 | 女娲方法论快速档（已故） |
| liuqiangdong | 刘强东 | 女娲方法论快速档 |
| mahuateng | 马化腾 | 女娲方法论快速档 |
| zhangyiming | 张一鸣 | 女娲方法论快速档 |

已移除：周迅（音色与人设均不再使用）。

生成方法论见 [alchaincyf/nuwa-skill](https://github.com/alchaincyf/nuwa-skill)。
