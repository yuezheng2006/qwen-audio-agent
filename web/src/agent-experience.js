export const CONVERSATION_LIMITS = '打断可用不等于已验收全双工。口头「记住了」以记忆列表为准。供应商可能留存音频。'

export const AGENT_EXAMPLES = [
  { id: 'continue', title: '继续聊', detail: '接着上次的话题，先确认上下文', text: '我们接着之前的话题聊。如果你没有之前的上下文，请先问我想继续哪件事。' },
  { id: 'files', title: '本地文件任务', detail: '先明确文件和范围，再交给 Agent', text: '我想整理一份本地文件。请先问我文件路径和希望得到的结果，先给出方案，确认后再修改文件。' },
  { id: 'memory', title: '记住与回忆', detail: '跨会话保存并按语义找回', text: '先告诉我你还记得哪些沟通偏好，再记住一条：使用中文，先说结论，再给出依据。如果当前记忆能力不可用，请明确告诉我。' },
  { id: 'knowledge', title: '资料问答', detail: '根据资料回答，并标明来源', text: '请根据我资料库中的内容回答问题，并给出引用来源。请先问我具体问题；没有相关资料时不要猜测。' },
  { id: 'service', title: '客服办理', detail: '核验后查单，改动先确认', text: '我是李明，注册邮箱 liming3021@example.com。请先核验身份，再查我名下的订单。如果要取消或退货，先把金额和后果说清楚，等我明确同意后再办理。' },
]

export function agentExperienceStatus({ gatewayReady, backend = {}, voiceConnectionState }) {
  return {
    gateway: gatewayReady ? '已连接' : '未连接',
    voice: voiceConnectionState === 'occupied' ? '其他入口占用' : voiceConnectionState === 'connected' ? '已连接' : voiceConnectionState === 'unavailable' ? '连接异常' : '待连接',
    agent: backend.enabled === false || backend.status === 'not_configured' ? '未配置' : !gatewayReady ? '待连接' : backend.ready ? '已就绪' : backend.status === 'failed' ? '启动失败' : '启动中',
  }
}
