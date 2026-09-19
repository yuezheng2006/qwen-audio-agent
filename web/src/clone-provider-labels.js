const SERVICES = {
  dashscope: { label: '通义语音', key: 'DASHSCOPE_API_KEY', description: '可用录音创建音色。' },
  fish: { label: 'Fish Audio', key: 'FISH_API_KEY', description: '导入已有音色 ID。' },
  minimax: { label: 'MiniMax', key: 'MINIMAX_API_KEY', description: '导入已有音色 ID。' },
  listenhub: { label: 'ListenHub', key: 'LISTENHUB_API_KEY', description: '播客生成，或导入说话人 ID。' },
}

export function cloneProviderInfo(id, services) {
  const info = SERVICES[id] || { label: '其他服务', description: '查看该服务返回的能力说明。' }
  const configured = services && Object.hasOwn(services, info.key) ? services[info.key] === true : null
  const status = configured === null ? '待检测' : configured ? '已配置' : '未配置'
  const tone = configured === null ? 'neutral' : configured ? 'ok' : 'warn'
  return { ...info, configured, status, tone }
}

export function cloneProviderOptions(ids) {
  return ids.map(id => {
    const info = cloneProviderInfo(id)
    return { value: id, label: info.label }
  })
}
