# Lingora Desktop

Rust/Tauri client shell for Lingora.

The client is intentionally a separate host from the Agent runtime:

- React is the replaceable workbench UI.
- Rust owns windows, native permissions, lifecycle, notifications, and platform adapters.
- The Agent/Gateway remains the shared local-first runtime and is reached through the published gateway protocol.
- Electron remains the compatibility client until this host reaches feature parity.

## Current delivery slice

The client now includes:

- the VoiceStudio-style workbench as the default surface;
- gallery, recording, clip preview/download, clone and voice selection flows;
- native Gateway health, start and stop commands;
- native API/WebSocket routing to the local Gateway;
- a bundle-aware Gateway runtime contract under Tauri's `runtime/` resource directory.

The Gateway remains a separate local-first process. The desktop host does not
embed Agent business logic, so the same protocol can be used by Web, macOS,
Windows, iOS and Android hosts.

## Development

From this directory:

```bash
cargo tauri dev
```

The Vite workbench uses port `5174` in this repository; the Tauri dev URL is kept in sync with that configuration.

To build a local macOS application bundle from the same directory:

```bash
cargo tauri build --debug --bundles app
```

The bundle is written to `src-tauri/target/debug/bundle/macos/Lingora.app`.

从仓库根目录执行 `npm run package:lingora-mac` 可生成优化后的 macOS `.app` 和 `.dmg`。
该命令会依次更新圆角图标、打包独立运行时、构建前端及客户端，产物位于
`src-tauri/target/release/bundle/`。未指定 `APPLE_SIGNING_IDENTITY` 时使用本地 ad-hoc 签名，
避免仅保留链接器签名而未封存应用资源；这不代表已完成 Developer ID 签名或 Apple 公证。
对外发行前须单独完成发行签名与公证流程。

For a local checkout, the host expects the repository Node runtime and its
installed dependencies. `LINGORA_RUNTIME_ROOT` can point to another Gateway
checkout, and `LINGORA_NODE_BINARY` can select a specific Node executable.

The runtime staging step also copies the platform's Node executable into the
bundle (`runtime/node` or `runtime/node.exe`). A release build therefore does
not require Node to be preinstalled on the target machine; each platform's
build pipeline must stage its own native Node binary. On macOS, the staging
step also relocates and ad-hoc signs Node's non-system dylib dependencies under
`runtime/lib`, so the bundled Gateway does not depend on Homebrew paths.

## 当前客户端界面与环境

- 六个功能页：工作室、声音库、克隆、故事、配音、模型与配置。系统朗读与云端文稿生成共用工作室，不另设重复的本机语音页。
- 模型与配置统一展示 ASR、实时对话及 TTS。目录来自已注册的引擎和项目调研清单，分别标注接入、配置及本机就绪状态；实时对话不自动标记为已验证全双工。
- macOS 安装包携带 Node、服务依赖、FFmpeg / FFprobe 及其非系统动态库。系统中文音色无需云端密钥；大型神经网络模型与本地模型服务并未随包安装。
- 第三方密钥在客户端填写，保存于本机用户配置，不写入安装包。已运行的 Gateway 需重启后读取新配置。
- 本轮验证覆盖六个页面在 320、390、640、768、980、1280 宽度下的布局、草稿保持、录音裁剪、媒体任务状态与无密钥首次启动。云端付费生成和大型模型推理未做端到端验证。

桌面图标以 `src-tauri/icons/icon.png` 为唯一输入。开发启动和应用构建前都会执行
`npm run package:lingora-icons`，生成 macOS ICNS、Windows ICO 和各尺寸 PNG，
避免只更新网页或 PNG 后仍将默认系统图标打进安装包。交付时还需检查安装包
`Info.plist` 指向的 ICNS 与源目录生成文件一致，并核验 Finder 的实际显示。

### macOS 圆角图标

`src-tauri/icons/icon.png` 使用带透明外缘的圆角图案；原方角素材保存在 `icons/archive/icon-square-source.png`。
执行 `npm run package:lingora-icons` 后，生成的 ICNS 和各尺寸 PNG 保留透明四角。
Tauri 与 Electron 的 macOS 打包共用该 ICNS；图标轮廓来自实际资源，不依赖网页 CSS。
