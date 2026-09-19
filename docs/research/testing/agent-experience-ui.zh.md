# 双 Agent 首页实现与验证

聆界默认进入对话首页，以 Voice Agent + Local AI Agent 为产品主线，声音创作九个页签与资料库保留。

## 实现

- `web/src/App.jsx`：默认对话；首页绑定现有健康状态；复用声音工作台、模型与配置、资料库入口。
- `web/src/AgentExperiencePanel.jsx` / `agent-experience.css`：展示两条能力线、Gateway连接状态、五个示例、记忆查看/修改/忘记。
- `web/src/agent-experience.js`：示例及状态判定。
- `web/src/MultimodalComposer.jsx`：接收带唯一ID的草稿请求，聚焦输入框，保留附件；中文输入法组合阶段 Enter 不发送。

“继续聊 / 本地文件任务 / 记忆偏好 / 资料问答 / 客服办理”只填入草稿，用户点击发送才进入既有会话流程。示例不直接执行模型、工具或记忆写入。

记忆仅在点击“查看记忆”后 GET `/api/memory?scope=all&limit=64`；有读取中、空态、失败和刷新。可见条目可修改或忘记，写入走 PATCH `/api/memory` 精确原文编辑。设置「一般 → 记忆」共用同一面板，并提供不含密钥的导出/导入。首页写明未验收全双工；口头确认以列表为准。

语音模型运行位置取决于所选服务，本机 Gateway / 本地 Agent 不等于模型本地推理，不承诺全双工。

## 验证

- `web/test/agent-experience.test.mjs`：2 项单元通过，覆盖独立 Gateway/Agent 状态及四场景草稿。
- 修改文件 ESLint 通过；Vite production build 通过。
- 默认首页、填草稿而不发送、保留附件、记忆查看/修改/忘记和既有九页签回归由 UI 集成任务统一验证；此文件不预先声明该批浏览器验收结果。
