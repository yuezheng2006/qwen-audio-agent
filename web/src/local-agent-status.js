export function localAgentStatus(health) {
  const backend = health?.backend
  if (!backend) return { ready: false, label: '未返回 Agent 状态', detail: '服务未提供后台 Agent 信息。' }
  const kind = backend.kind || backend.protocol
  if (kind === 'none') return { ready: false, label: '未启用后台 Agent', detail: '当前仅使用前台语音能力，未连接执行任务的后台 Agent。' }
  if (backend.ok === true) return { ready: true, label: '已连接', detail: '后台报告连接就绪；尚未执行任务验证。' }
  const states = { NOT_INSTALLED: '未安装', CONFIG_REQUIRED: '需要配置', AUTH_REQUIRED: '需要登录', START_TIMEOUT: '启动超时', PROCESS_EXITED: '进程已退出', NOT_STARTED: '尚未启动', STARTING: '启动中', BACKEND_STARTING: '启动中', STOPPED: '已停止', PROTOCOL_MISMATCH: '协议不兼容' }
  return { ready: false, label: states[backend.code] || '尚未就绪', detail: backend.error || '请检查后台 Agent 的安装、登录和连接配置，再重新检查。' }
}
