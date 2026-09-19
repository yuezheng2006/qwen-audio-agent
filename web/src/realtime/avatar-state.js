export const initialAvatarState = () => ({ available: false, state: 'off' })

/** LiveAvatar is wired, but Chinese lip-sync and full-duplex are unverified. Keep the entry off the conversation chrome. */
export const LIVE_AVATAR_UI_EXPOSED = false

export function showLiveAvatarEntry(avatar) {
  return Boolean(LIVE_AVATAR_UI_EXPOSED && avatar?.available)
}

export function avatarSessionOpen(avatar) {
  return ['connecting', 'ready', 'active'].includes(avatar?.state)
}

export function reduceAvatarState(previous, event) {
  if (event.type !== 'avatar.state') return previous
  if (previous.state === 'stopping' && ['connecting', 'ready', 'active'].includes(event.state)) return previous
  const next = { ...previous, ...event }
  if (!['ready', 'active'].includes(next.state)) {
    delete next.room
    delete next.sessionId
  }
  return next
}

export function avatarStatusMessage(avatar) {
  if (avatar.state === 'connecting' || avatar.state === 'ready') return '数字人正在连接…'
  if (avatar.state === 'stopping') return '正在关闭数字人…'
  if (avatar.state === 'error') {
    if (avatar.reason === 'session_idle') return '数字人已因空闲结束，已恢复语音模式。'
    if (avatar.reason === 'session_expired') return '本次数字人体验已结束，已恢复语音模式。'
    return '数字人暂时不可用，已恢复语音模式。'
  }
  if (avatar.state === 'active' && avatar.sandbox) return '体验模式 · 单次约 1 分钟，不计额度'
  if (avatar.state === 'active') return '按会话计费 · 口型可能不同步'
  return ''
}
