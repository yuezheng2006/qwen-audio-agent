function endpointName(value) {
  try {
    const url = new URL(String(value || ''))
    return url.host
  } catch {
    return ''
  }
}

export function memoryCapabilityView(memory = {}, { gatewayReady = true } = {}) {
  if (!gatewayReady) {
    return {
      state: 'offline',
      label: '长期记忆',
      status: '待连接',
      summary: '连接 Gateway 后显示当前记忆能力。',
      details: [],
    }
  }
  const provider = memory?.provider || {}
  const key = String(provider.key || '').trim().toLowerCase()
  if (!memory?.configured || !key) {
    return {
      state: 'missing',
      label: '长期记忆',
      status: '未配置',
      summary: '当前 Gateway 没有启用长期记忆。',
      details: [],
    }
  }
  const warning = String(memory.warning || '').trim()
  const semantic = provider.capabilities?.semanticQuery === true
  const endpoint = endpointName(memory.endpoint)
  if (key === 'evermind') {
    return {
      state: warning || memory.ok === false ? 'warning' : 'ready',
      label: 'EverOS 长期记忆',
      status: warning || memory.ok === false ? '同步异常' : '已启用',
      summary: '本机 Markdown 保留可编辑快照，Agent 可按语义召回跨会话信息。',
      details: [
        endpoint ? `EverOS：${endpoint}` : 'EverOS：本机服务',
        semantic ? '自然语言语义召回' : '读取已保存记忆',
        '新增内容先保存，索引稍后可查',
        '已抽取情节暂不支持删除',
      ],
    }
  }
  if (key === 'markdown') {
    return {
      state: warning || memory.ok === false ? 'warning' : 'ready',
      label: '本机文件记忆',
      status: warning || memory.ok === false ? '保存异常' : '已启用',
      summary: 'Agent 使用 USER.md 与 MEMORY.md 保留明确偏好和长期事实。',
      details: ['本机可编辑', '跨会话保留', '不提供语义检索'],
    }
  }
  return {
    state: warning || memory.ok === false ? 'warning' : 'ready',
    label: provider.label || '长期记忆',
    status: warning || memory.ok === false ? '连接异常' : '已启用',
    summary: semantic ? 'Agent 可按语义查询已保存的长期信息。' : 'Agent 可读取已保存的长期信息。',
    details: semantic ? ['自然语言语义召回'] : [],
  }
}
