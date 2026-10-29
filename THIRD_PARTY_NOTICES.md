# Third-Party Notices

qwen-audio-agent 使用并分发若干开源组件。项目自身使用 Apache License 2.0；
第三方组件仍分别受其原许可证约束。

主要组件包括：

| Component | License | Project |
| --- | --- | --- |
| Electron | MIT | https://github.com/electron/electron |
| React / React DOM | MIT | https://github.com/facebook/react |
| Express | MIT | https://github.com/expressjs/express |
| pinyin-pro | MIT | https://github.com/zh-lx/pinyin-pro |
| ws | MIT | https://github.com/websockets/ws |
| Silero VAD (k2-fsa 16 kHz ONNX export) | MIT | https://github.com/snakers4/silero-vad |
| sherpa-onnx-node | Apache-2.0 | https://github.com/k2-fsa/sherpa-onnx |
| ONNX Runtime (sherpa native runtime dependency) | MIT | https://github.com/microsoft/onnxruntime |
| Vite | MIT | https://github.com/vitejs/vite |
| react-markdown | MIT | https://github.com/remarkjs/react-markdown |
| remark-gfm | MIT | https://github.com/remarkjs/remark-gfm |
| node-qrcode | MIT | https://github.com/soldair/node-qrcode |
| electron-builder | MIT | https://github.com/electron-userland/electron-builder |
| Agent2Agent Protocol JavaScript SDK | Apache-2.0 | https://github.com/a2aproject/a2a-js |
| Agent Client Protocol TypeScript SDK | Apache-2.0 | https://github.com/agentclientprotocol/typescript-sdk |
| Codex ACP adapter | Apache-2.0 | https://github.com/agentclientprotocol/codex-acp |
| Claude Agent ACP adapter | Apache-2.0 | https://github.com/agentclientprotocol/claude-agent-acp |
| Model Context Protocol TypeScript SDK | MIT | https://github.com/modelcontextprotocol/typescript-sdk |
| Zod | MIT | https://github.com/colinhacks/zod |
| concurrently | MIT | https://github.com/open-cli-tools/concurrently |
| border-beam | MIT | https://libraries.dev/beam |
| thinking-orbs | MIT | https://libraries.dev/orbs |
| voice-glow | MIT | https://libraries.dev/voice |

完整、可复现的依赖版本记录在 `package-lock.json`。npm 安装保留每个依赖包自带的
许可证文件；Electron 安装包同时保留 Electron/Chromium 自带的许可证与 notices。
发布者在升级或新增依赖时必须检查其许可证兼容性，并同步更新本文件。

可选安装组件（不在框架默认依赖或安装包中）：

| Component | Version | License | Project |
| --- | --- | --- | --- |
| Muse Code SDK | 0.1.1 | MIT | https://github.com/meta-models/muse-code-sdk |
| audio.cpp runtime | v0.7.4 | Apache-2.0 | https://github.com/0xShug0/audio.cpp |

仅显式安装 Muse 后台时下载该 SDK；其版本由后台安装目录声明固定。
audio.cpp 运行时及语音模型同样按需下载，不进入 npm、DMG、NSIS 或 ASAR。
模型权重适用其各自上游许可证；首次安装或导入前必须由用户明确接受，
目录记录固定 revision、大小与 SHA-256，但不改变模型原许可证。


## Design references

VoiceStudio ([debpalash/VoiceStudio](https://github.com/debpalash/VoiceStudio),
AGPL-3.0) is acknowledged as a reference for local speech runtime readiness,
installation recovery and capability presentation. The 2026-10-06 review used
commit `28801c89a0d56afa82e859c01d9ff82ea31e2d67`. This reference does not bundle
VoiceStudio source code or add it as a runtime dependency. Our implementation
uses this repository's existing Node/Electron architecture.

## Smart Turn local endpoint detection

Smart Turn v3.2 CPU weights, BSD-2-Clause, are sourced from Pipecat commit
`53d313b176f65246e451282d5d03537574f54835`; the installer verifies SHA-256.
Installed weights are included in Lingora builds with
`config/licenses/Smart-Turn-LICENSE.txt`. Feature extraction uses
Hugging Face Transformers.js (Apache-2.0); inference uses ONNX Runtime (MIT).
