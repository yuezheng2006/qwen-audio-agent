const SERVICES = {
  dashscope: { label: '通义语音（阿里云）', key: 'DASHSCOPE_API_KEY', description: '可用录音创建音色，也可导入已有音色。' },
  fish: { label: 'Fish Audio（语音合成）', key: 'FISH_API_KEY', description: '先在 Fish Audio 创建音色，再将音色 ID 导入这里使用。' },
  minimax: { label: 'MiniMax（海螺语音）', key: 'MINIMAX_API_KEY', description: '先在 MiniMax 创建音色，再将音色 ID 导入这里使用。' },
  listenhub: { label: 'ListenHub（语音合成）', key: 'LISTENHUB_API_KEY', description: '导入 ListenHub 已有的说话人 ID，用于语音合成。' },
}
export function cloneProviderInfo(id, services) {
  const info = SERVICES[id] || { label: '其他语音服务', description: '请查看该服务返回的能力说明。' }
  const configured = services && Object.hasOwn(services, info.key) ? services[info.key] === true : null
  return { ...info, configured, status: configured === null ? '配置待检测' : configured ? '已配置密钥' : '未配置密钥' }
}
