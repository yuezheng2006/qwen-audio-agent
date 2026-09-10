# AutoSubs：聆界可选字幕扩展

当前主流程已调整为聆界自有转录、校对、排版和导出，默认不依赖或探测 AutoSubs。本文记录可选扩展的接入范围。

核验日期：2026-09-08。参考官方 [README](https://github.com/tmoroney/auto-subs)、[CLI.md](https://github.com/tmoroney/auto-subs/blob/main/CLI.md)、[CLI 源码](https://github.com/tmoroney/auto-subs/blob/main/AutoSubs-App/src-tauri/src/cli.rs) 与 [JSON 结构](https://github.com/tmoroney/auto-subs/blob/main/AutoSubs-App/src-tauri/src/transcript_types.rs)。

## 已接入的使用流程

在既有转录页选择 AutoSubs，检查本机 CLI → 选择模型并明确允许首次下载 → 上传媒体、开始转录 → 校对每条文字、开始结束时间和说话人 → 导出 TXT / SRT / VTT / JSON。无需新增同类功能页。

- CLI 使用官方程序；`LINGORA_AUTOSUBS_PATH` 可指定可执行文件，否则查找 `autosubs`。本次未修改用户配置、未安装模型或调用真实识别模型。
- `--version` 仅检查程序。程序存在不等于模型已下载，界面明确显示缓存未核验。官方 CLI 没有文档化的离线开关，且首次自动下载，故未勾选允许时本接入拒绝启动。说话人区分也可能增加模型下载。
- 参数使用 execFile 数组，不经 shell；仅接收模型、语言和说话人区分等受限选项，不接受客户端指定可执行路径。
- JSON 的秒级句子时间转为现有毫秒结构，保留说话人和词级时间；编辑句子后清除该条过时词级信息。导出的 JSON 是聆界规范化结构，不声称能作为 AutoSubs 项目文件回导。
- 校对只保存在当前页面；必须导出保存。非法/倒序时间阻止字幕导出，TXT 仍可保存文字。
- 取消沿 HTTP → AbortController → FFmpeg / AutoSubs 子进程传播；取消后迟到结果不能复活任务，其他用户不能取消该任务。

## 官方能力与尚未接入的部分

官方另支持 Whisper / Parakeet / Moonshine 等模型、字幕密度和行长、大小写/标点格式化、翻译、GPU 选择。首批未提供这些批量字幕样式、翻译和高级参数操作，也未提供视频字幕烧录、字幕时间线拖拽、工程保存恢复。

[Resolve 桥接文档](https://github.com/tmoroney/auto-subs/blob/main/Resolve-Integration/README.md) 说明由 Resolve 内 Lua 服务监听 `127.0.0.1:56002`，Rust `resolve_bridge` 发 HTTP POST，再调用 Resolve / Fusion API。当前聆界没有安装该脚本、连接正在运行的 Resolve 或操作真实时间线，因此**剪辑软件桥接未完成**。官方 Adobe CEP 扩展可向 Premiere 导入字幕轨、向 After Effects 创建文字层；也没有接入聆界。

## 验证边界

持久测试覆盖 CLI 缺失与下载门槛、真实隔离子进程 JSON / speaker / words 解析、进程取消和损坏 JSON；真实 loopback HTTP + FFmpeg + 替身 CLI 覆盖取消和 owner 隔离；浏览器覆盖配置状态恢复、取消、字幕校对、无效时间、VTT/JSON 下载及窄屏。替身 CLI 不代表真实模型识别质量、速度或许可证适用性已验证。
