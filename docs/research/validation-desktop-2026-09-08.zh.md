# 聆界桌面独立回归：2026-09-08

## 结论与范围

当前 macOS 开发包的本机运行资源、图标资源和基础语音生成验证通过。配置写入发现一处 dotenv 编码缺陷，已在源码修正并增加回归测试。该修复尚未重新打入本次检查的旧开发包，需主任务统一打包后交付。

本轮没有修改用户配置或密钥，没有启动/停止 Gateway，没有退出或重启客户端，没有修改 web/dist 或并行重新打包。生成音频和配置测试均使用自动清理的临时目录。

## 已执行验证

| 项目 | 方法 | 结果 |
| --- | --- | --- |
| 环境配置 | `node --test test/lingora-environment.test.mjs` | 5/5 通过；覆盖保留已有值、只接受已知服务字段、换行注入拒绝、标点及引号/反斜杠往返、无损编码失败时不改文件 |
| Rust 桌面合约 | `cargo test --manifest-path clients/lingora-desktop/src-tauri/Cargo.toml` | 2/2 通过；编译通过，固定启动参数及 Gateway 所有权判断通过 |
| 静态检查 | 对修改的脚本和测试运行 ESLint，运行 `git diff --check` | 通过 |
| 空配置环境 | 使用包内 Node 执行包内环境检查，环境仅提供系统 PATH、HOME 和独立临时 QWAUDIO_CONFIG_DIR | Node v26.3.1、runtimeReady、localSpeech、ffmpeg、ffprobe 全部就绪；四个云服务均为 false；临时目录未产生任何文件 |
| 本机中文音频 | 直接执行与 Rust 相同的 `/usr/bin/say` 参数，标准输入提供固定中文短句，包内 ffprobe 校验 | Tingting；WAV 90,110 字节，PCM signed 16-bit little-endian、24 kHz、单声道、1.791958 秒 |
| 动态库完整性 | 对包内 Node、FFmpeg、ffprobe 和 42 个动态库执行 `otool -L` | 45 个 Mach-O 的所有非系统依赖均指向包内且存在，无 Homebrew 外部路径依赖 |
| 图标资源 | 读取 Info.plist 的 CFBundleIconFile 并与源码 ICNS 比较 | 字节一致；SHA-256 `77166ee2e842f0693f24dea807a1e9695413bf4590ad5c045ca90119daff64e2` |
| 敏感配置排除 | 检查 bundle/runtime 下 `.env*` 文件 | 0 个 |

检查对象：`clients/lingora-desktop/src-tauri/target/debug/bundle/macos/Lingora.app`。上述结论仅对应检查时磁盘上的开发包。

## 已修复缺陷

`scripts/lingora-environment.mjs` 原先使用 `JSON.stringify` 写 dotenv 值。Node `parseEnv` 不按 JSON 规则还原字符串，导致带反斜杠的值被加倍，带双引号的值被截断。普通字母数字密钥测试无法发现这个问题。

现在选择输入中未出现的 dotenv 引号，保持反斜杠原样，并在写文件前检查解析结果是否与输入完全相同。无法无损表示的输入拒绝保存，原文件保持不变。整个修复只使用测试假值，无真实凭证输出。

## 尚未验证及边界

- Rust 单元测试不等同于完整 Tauri IPC/UI 端到端测试；本轮没有操作窗口。音频验证调用系统命令，未覆盖按钮至 Rust command 的整条链路，也没有主观听音评估。
- 无第三方服务凭证请求、神经语音模型权重安装或真实云端合成；不据此声明各服务端到端可用。
- 未验证新上游特性，也未进行合并；这些是独立任务。
- 未重新执行 `cargo tauri build`，避免多任务同时修改包资源。源码配置修复需要最终统一构建。
- 未验证正式签名、公证、Gatekeeper、另一台干净 Mac、Windows/Linux、Dock 缓存刷新。
- 后续补测已将 localSpeech 检测与 Rust 对齐：必须成功列出音色且包含 `zh_CN`，仅有英文音色或命令失败均不就绪。新增测试通过；此更新同样需要最终重新打包。

## 本地 Agent 接入状态补充

复用「模型与配置 → 本机与服务配置」入口，新增独立 `LocalAgentStatusPanel`，不新增功能 tab。界面通过真实 `/api/health` 读取 Gateway、后台 Agent 与 MCP 登记信息；后台就绪单独判断，不用 Gateway 的 `ok` 代替。界面说明通过现有配置接入、在「对话」发起任务并查看任务卡，未添加第二套任务执行器或配置写入接口。

- 本机现有服务只读检查：HTTP 200、Gateway ok；Claude Code 后台报告 READY/ok=true；MCP 初始化且登记 0 个工具。没有发起执行任务，不能据此声称工具执行已经验证。
- UI 自动化使用隔离 headless Chrome 和模拟健康响应，覆盖连接成功、503 断开后清除旧 Agent/MCP 状态、重新连接恢复、390px 页面无横向溢出，全部通过。脚本 `/tmp/lingora-layout-check/local-agent.cjs`。
- 连接请求 10 秒超时，卸载时取消请求；错误时不保留绿色就绪标识。
- `local-agent-status.test.mjs` 验证 Gateway 与 backend 就绪分离、禁用后台不误报 ready、进程退出状态；连同环境配置/中文音色共 7 项测试通过。新增组件与修改文件 ESLint、diff check 通过。
- 未安装或启动任何第三方 Agent、未改真实配置、未调用工具；真实任务执行验收仍应由主任务在明确测试范围内进行。
