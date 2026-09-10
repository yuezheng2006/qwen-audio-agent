import assert from 'node:assert/strict'
import test from 'node:test'
import { CAPABILITY_ENTRIES, friendlyStackLabel, modelCapabilitySummary } from '../src/conversation-capability.js'

test('capability summary uses structured modes when metadata is current', () => {
  const summary = modelCapabilitySummary(
    { metadataStatus: 'current', label: '级联语音栈', id: 'qwen-audio-3.0-asr-flash-streaming', modelInputModes: ['audio', 'text'] },
    { gatewayReady: true, routeMatchesRuntime: true },
  )
  assert.equal(summary.state, 'ready')
  assert.equal(summary.headline, '级联语音栈')
  assert.deepEqual(summary.items.map(item => item.label), ['语音', '文字'])
  assert.equal(summary.action, null)
})

test('capability summary stays honest when the gateway is down or metadata is missing', () => {
  assert.equal(modelCapabilitySummary({}, { gatewayReady: false }).state, 'offline')
  assert.equal(modelCapabilitySummary({ id: 'qwen-audio-3.0-asr-flash-streaming' }, { gatewayReady: true }).headline, '能力摘要不可用')
  assert.equal(modelCapabilitySummary({ id: 'qwen-audio-3.0-asr-flash-streaming' }, { gatewayReady: true }).action, 'catalogue')
  assert.equal(modelCapabilitySummary({}, { gatewayReady: true }).state, 'missing')
  assert.equal(modelCapabilitySummary({ metadataStatus: 'current' }, { gatewayReady: true, routeMatchesRuntime: false }).state, 'pending')
})

test('engine IDs are never the primary stack label', () => {
  assert.equal(friendlyStackLabel({ label: 'qwen-audio-3.0-asr-flash-streaming', id: 'qwen-audio-3.0-asr-flash-streaming' }), '')
  assert.equal(friendlyStackLabel({ label: '级联语音栈', id: 'qwen-audio-3.0-asr-flash-streaming' }), '级联语音栈')
})

test('entry chips cover VoiceStudio modules used from conversation', () => {
  assert.deepEqual(CAPABILITY_ENTRIES.map(item => item.label), ['声音库', '声音设计', '声音克隆', '合成', '模型与配置', '资料库', '查看记忆'])
})
