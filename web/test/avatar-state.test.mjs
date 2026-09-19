import assert from 'node:assert/strict'
import test from 'node:test'
import {
  avatarSessionOpen,
  avatarStatusMessage,
  initialAvatarState,
  LIVE_AVATAR_UI_EXPOSED,
  reduceAvatarState,
  showLiveAvatarEntry,
} from '../src/realtime/avatar-state.js'

test('avatar session is open only while connecting ready or active', () => {
  assert.equal(avatarSessionOpen(initialAvatarState()), false)
  assert.equal(avatarSessionOpen({ state: 'connecting' }), true)
  assert.equal(avatarSessionOpen({ state: 'ready' }), true)
  assert.equal(avatarSessionOpen({ state: 'active' }), true)
  assert.equal(avatarSessionOpen({ state: 'stopping' }), false)
})

test('avatar status copy is honest about sandbox billing and lip sync', () => {
  assert.equal(avatarStatusMessage({ state: 'connecting' }), '数字人正在连接…')
  assert.equal(
    avatarStatusMessage({ state: 'active', sandbox: true }),
    '体验模式 · 单次约 1 分钟，不计额度',
  )
  assert.equal(
    avatarStatusMessage({ state: 'active', sandbox: false }),
    '按会话计费 · 口型可能不同步',
  )
  assert.equal(
    avatarStatusMessage({ state: 'error', reason: 'session_expired' }),
    '本次数字人体验已结束，已恢复语音模式。',
  )
  assert.equal(
    avatarStatusMessage({ state: 'error', reason: 'session_idle' }),
    '数字人已因空闲结束，已恢复语音模式。',
  )
})

test('LiveAvatar entry stays hidden until the product is complete', () => {
  assert.equal(LIVE_AVATAR_UI_EXPOSED, false)
  assert.equal(showLiveAvatarEntry({ available: true, state: 'off' }), false)
  assert.equal(showLiveAvatarEntry(undefined), false)
})

test('stopping avatar ignores late connecting events', () => {
  const stopping = reduceAvatarState(
    { available: true, state: 'stopping' },
    { type: 'avatar.state', state: 'connecting', available: true },
  )
  assert.equal(stopping.state, 'stopping')
})
