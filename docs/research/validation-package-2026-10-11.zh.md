# macOS 打包与界面精修（2026-10-11）

## 本轮界面改动

克隆完成状态改为独立的柔和强调色结果区，标题、说明、主要操作分层排列；宽屏下试听入口右对齐，窄屏可自动换行。名称输入补充示例，未准备音频时说明录音、命名、试听的操作顺序。沿用现有主题色、字号和间距令牌。

克隆生命周期与全工作区响应式回归合计 12/12 通过，ESLint 和差异空白检查通过。新版截图及日志保存在 `output/qa/2026-10-11/package-ui/`。这些是浏览器自动化证据，不代替原生窗口验收或真实克隆音质评估。

## 打包入口

仓库根目录执行：

```sh
npm run package:lingora-mac
```

该命令生成优化版 Apple Silicon 客户端 `.app` 和 `.dmg`，包括圆角图标、前端资源及本地 Gateway 运行时。默认使用 ad-hoc 签名；若已设置 `APPLE_SIGNING_IDENTITY`，则保留调用者的签名身份。没有进行 Developer ID 发行签名或 Apple 公证。

产物位置：

- `clients/lingora-desktop/src-tauri/target/release/bundle/macos/Lingora.app`
- `clients/lingora-desktop/src-tauri/target/release/bundle/dmg/Lingora_0.1.0_aarch64.dmg`

客户端自身版本仍为 `0.1.0`，运行时包版本为 `2.0.1`，没有擅自调整发布版本。

## 包内验证

- Info.plist 指向 `icon.icns`，内容与圆角图标源目录生成文件一致。
- 包内 Node、FFmpeg、FFprobe 均可独立执行。
- 排除第三方依赖目录后扫描运行时，未发现 `.env`、`.env.*` 或 `config.env`。
- 在独立临时目录、空配置和精简 PATH 下执行包内 Gateway：正常配置门禁正确拒绝缺失密钥的启动；仅针对健康检查启用 `QWEN_AUDIO_ALLOW_UNCONFIGURED=1` 后，健康接口返回 `ok: true`。测试进程已停止，原有 Gateway 未受影响。
- 首次默认构建发现资源未封存的链接器签名，已将本地打包入口改为显式 ad-hoc 签名后重新构建。
- 重建的应用通过 `codesign --verify --deep --strict`，资源封存记录包含 6,051 个文件；最终 DMG 通过 `hdiutil verify`，校验和与构建日志存于上述证据目录。

本包不携带大型克隆模型，真实云端克隆仍需配置样本传输地址。原生桌面自动控制通道故障尚未恢复，未覆盖已安装应用或宣称原生逐屏验收完成。
