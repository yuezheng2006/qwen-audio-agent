# 核心语音基线验证（2026-09-08）

本报告针对当前工作区，尚未合并 upstream。运行环境为 macOS、Node v24.15.0。测试使用伪服务、内存对象、临时目录和 loopback WebSocket，不验证收费云模型效果或神经模型实际推理。

## 结果

| 范围 | 命令 | 结果 |
| --- | --- | --- |
| server 全套（最终本轮） | `npm test --workspace server` | 1390 通过，0 失败，0 跳过 |
| 级联、实时、工具、记忆重点集合 | 见下文 | 332 通过，0 失败，0 跳过；已包含于全套，不重复计数 |
| Web 客服连接 URL 与语音状态 | `node --test web/test/voice-state.test.mjs` | 12 通过，0 失败，0 跳过 |
| 根协议初始小集合 | gateway、realtime、voice 等测试 | 72 通过；后续完整根测试由主任务执行，不重复计数 |
| 修改文件 ESLint / 差异空白检查 | `npx eslint <修改文件>`、`git diff --check` | 通过 |

重点集合命令：

```sh
node --test server/test/cascade-*.test.mjs server/test/realtime-*.test.mjs server/test/frontend-tool-*.test.mjs server/test/tool-call-handler*.test.mjs server/test/memory-*.test.mjs server/test/frontend-memory-service.test.mjs server/test/voicemem-turn-context.test.mjs
```

全套包括并行任务同期已落地的媒体修复，因此以主任务最终汇总运行结果为最新依据。原始输出保存在 `/tmp/lingora-server-final.tap`、`/tmp/lingora-voice-regression-fixed.tap`、`/tmp/lingora-workspace-web.tap`。

## 发现和修复

1. 级联权限测试仍期待原始授权 ID。保持现有安全引用实现，更新断言验证散列引用、task ID、操作和允许决策，同时禁止原始 ID 暴露。
2. Gateway 装配测试的四个记忆/文档案例缺少伪 backend，继承本机配置后启动 Claude ACP，所有断言通过却无法退出。注入已有 `disabledBackend()`，独立 13 项在约 4.5 秒正常结束。本次测试生成的 ACP 子进程已停止，没有发起模型任务；未停止用户已有客户端进程。
3. 声音预设 fixture 使用 `process.cwd()`，从 server workspace 执行时找不到资源。改为相对测试文件定位，保留四个预设的原始断言。
4. 人设模块存在但未接入新上下文。通过 `resolveAssistantProfile()` 恢复显式声音/人设选择，仍位于 `authority="persona_only"` 的低权限配置块；基础系统策略保持独立，主机指定 profile 优先。新增目录穿越拒绝和长度边界测试。旧“修改基础 PROMPT”断言改为验证最终 profile 语义。
5. 知识命中未进入上下文。恢复有界 `knowledgeHits` 数据块，最多 8 条、每条内容 1500 字符，转义尖括号避免资料伪造标签；知识内容只作为事实材料。客服不注入个人记忆和个人 episode。
6. 客服连接参数被客户端忽略，Gateway 也未恢复工作区边界。现在 URL 升级握手验证 workspace/token，客服会话使用 `support::owner`，连接后伪装工作区将关闭。客户端只消费允许的 workspace/token，不把任意 extras 覆盖协议字段。客服工具同时在展示和执行端受白名单约束；知识检索绑定客服工作区，HTTP 升级任务使用相同 owner 命名空间。
7. 修正 Fish/ListenHub/MiniMax、author-voice 的多余转义和一个测试未使用参数，行为保持一致。

## 覆盖重点和限制

- 级联切句、VAD、打断、取消后迟到音频、实时恢复、工具权限、记忆与 VoiceMem 检索均有现有回归覆盖。
- 新增真实 loopback 握手案例：缺令牌、错令牌、未知工作区均拒绝；个人连接广告客服工作区以 1008 关闭；客服会话读取的 owner 全部隔离。
- 新增客服工具执行拒绝和 HTTP 升级任务 owner 断言，避免仅隐藏 UI 工具。
- 未测试实际麦克风输入、收费模型、网络延迟、神经 TTS 音质或本机模型硬件性能。通过测试不等同于所有供应商在线端到端验证。
- 此轮没有集成上游 MiniCPM-o、VoiceMem 新协议或其他新能力；这些仍需分批集成后重跑对应测试。

## 同期交叉审阅

已向主任务报告两项媒体问题：系统 TTS 的 FFmpeg stdout 需要显式二进制编码，避免 UTF-8 破坏 PCM；合成选项不应覆盖受保护的 outputDir/ownerId/segments。另提示既有媒体 job/output 查询尚无 owner 校验。相关修复与验证由主任务负责，本报告不提前宣称已解决。

## 打包启动阻塞追加诊断

最终包真实启动时曾停在 `gateway.lease_acquired`，两分钟以上不监听。仅对本次 Gateway PID 71566 做只读检查：它的子进程为 npm，macOS `sample` 栈显示 `node::SyncProcessRunner::Spawn`。根因是 index 在监听前同步执行 `ensureBackendSkills()`，缺失技能触发 `npx skills`，每个来源最长等待 600 秒；与人设/知识模块无关。

修复使用 Rust 桌面入口明确设置 `QWEN_AUDIO_AGENT_DESKTOP=1`。`ensureGatewayBackendSkills()` 对桌面只读取技能 lock 和安装目录，发现缺失后记录延后安装，不执行联网补装。普通 CLI 启动和显式技能命令保持原有行为。没有修改用户配置或技能文件。

新增测试使用临时 lock 和会报错的安装器 stub，验证桌面不调用安装器、原 lock 不变且随后 loopback HTTP 可正常监听；另验证未设置桌面标记的 CLI 仍调用安装器。命令 `node --test server/test/desktop-startup-skills.test.mjs cli/test/skill-library.test.mjs`：15/15 通过，零跳过；相关 ESLint 通过。真正新包启动验证由主任务重打包后执行。
