# 聆界能力测试

执行入口：

```sh
npm run test:lingora:unit
npm run test:lingora:integration
npm run test:lingora
```

`node scripts/test-lingora.mjs --list` 可预览能力与文件清单，不执行测试、不生成通过结论。

清单来源：`core-map.json`、`studio-map.json`、`ui-map.json`；媒体能力及设计、读物、转录、配音的浏览器交叉验收由 `scripts/lingora-test-manifest.mjs` 补充。每项能力同时列出单元与集成的文件路径、精确测试标题和验证边界。运行每个映射文件的全部测试，并按实际 `node:test` 事件核对文件与标题；失败、跳过、TODO、缺失及不唯一的映射均不会判定通过。被选择文件中未映射的失败也会导致非零退出码。

输出 `.test-results/lingora/unit.{json,md}`、`integration.{json,md}` 或 `all.{json,md}`，包含时间、能力矩阵、逐条实际事件与边界。单阶段报告只表示该阶段通过，不能代替另一阶段。修改映射或测试后需要重新运行，不可沿用旧报告。

集成按文件串行执行，使用临时目录和回环端口；浏览器测试启动独立 Vite 并隔离 HTTP/WS，不访问用户正在运行的服务。需安装浏览器；macOS 默认 Chrome，其它平台默认 Playwright Chromium，也可设置 `PLAYWRIGHT_EXECUTABLE_PATH` 或 `PLAYWRIGHT_CHANNEL`。媒体集成需本机 FFmpeg/ffprobe。

这是能力回归清单，不是百分之百代码覆盖率证明。真实云模型效果、付费 API 凭据、麦克风硬件、实际 Native IPC 与尚未合并的上游能力不因 fixture 测试通过而获得验收。
