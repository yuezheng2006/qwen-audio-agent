# Mural 参考分析

> 官方仓库：[Chuloo/mural](https://github.com/Chuloo/mural)  
> 记录日期：2026-09-15  
> 核验：README（gh，933 star / 193 fork）；不作为聆界运行时依赖。

## 它是什么

Mural 是开源的对话式语言学习 App，口号是 “The language app you eventually delete”。核心闭环：对着动画光球用目标语言说话，从回答里提取证据，温和纠错，可选含义字幕，生词进入后续对话复习。学习记录留在设备，用自己的 OpenAI key（BYOK），无 Mural 账号。

这是语言课产品。聆界是 Voice Agent + Local AI Agent。只借工程与克制，不借课程。
Mural 是**在场对话**落地原型：核心必须让换一套界面就能做出同类应用，见 [落地场景](../architecture/landing-scenarios.zh.md)。

## 值得借鉴

### 1. 把能力边界写进用户能看见的地方

README 反复自我设限：回忆条不是校准遗忘概率、不是证书；合成打字的真机检查不能证明真人 ASR；发音与教学效果需母语者复核后才可宣称。用量显示是估算，会话时限不是账单上限。`store: false` 不免除供应商留存。

聆界测试地图和 LiveAvatar 文档已经有同类句子。缺口在首页、设置和数字人按钮旁：未验收全双工、按会话计费、口型不同步，应同样露出来。

### 2. Agent-first 安装词

README 内置一段可粘给 Codex 的 prompt：clone、测、装；人只处理签名和在 App 内录入 key。明确禁止把 key 贴进聊天、从 Keychain 读取或写入源码/日志。

聆界安装文档仍是人读步骤。本机 Gateway + Web `5174` / 桌面 Tauri 适合补一段可粘给 Cursor 的启动词，同样禁止 key 进对话。

### 3. 记忆可带走，密钥不进包

JSON 学习备份可导出/导入，iPhone 与 Android 按解码后语义校验。API key 在 Keychain，排除在学习备份之外。

聆界已有 `USER.md` / `MEMORY.md` 与 GET/PATCH `/api/memory`。设置只提示卸载不删目录，还没有一键备份。补导出/导入时必须排除 `config.env` 密钥。

### 4. 契约与金样本，而不是共享 UI

教学逻辑在端上各写一遍；发给模型的 prompt、数值常量和备份必填字段用脚本与 `shared/fixtures` 两端同测。

聆界 Web / Tauri / Electron 会继续并存。先锁文档控制面金样本，不要先共享一套 UI。

## 不直接引入

- 八个语言模块、24 个话题、回忆条、拼音作为学习证据；
- SwiftUI + Compose 双原生客户端，或把 Capacitor / 手机配对码做成产品入口；
- 绑定 GPT-Live-1 / GPT-5.6 Luna；
- 托管分钟账本和 App Store 商业化开关。

## 对聆界的落地

1. 「一般 → 记忆」已支持导出/导入，密钥字段与 `config.env` 不进包。
2. 首页与设置已写明：未验收全双工、用量估算、供应商可能留存。
3. README / 安装指南已增加 Agent 启动词。
4. 情节记忆和 notes 面板可以做「从对话留下证据」，对象是事实和待办，不是生词 SRS。

## 参考来源

- [Mural README](https://github.com/Chuloo/mural/blob/main/README.md)：产品边界、安装词、隐私与 live 检查口径。
- [仓库](https://github.com/Chuloo/mural)：iOS / Android / shared contracts。
