import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryCapabilityView } from '../src/memory-capability.js'

test('presents EverOS as semantic cross-session memory with local snapshots', () => {
  const view = memoryCapabilityView({
    ok: true,
    configured: true,
    endpoint: 'http://127.0.0.1:8088',
    provider: {
      key: 'evermind',
      label: 'EverOS local memory',
      capabilities: { semanticQuery: true },
    },
  })
  assert.equal(view.state, 'ready')
  assert.equal(view.label, 'EverOS 长期记忆')
  assert.match(view.summary, /Markdown.*语义召回/u)
  assert.ok(view.details.includes('EverOS：127.0.0.1:8088'))
  assert.ok(view.details.includes('已抽取情节暂不支持删除'))
})

test('keeps offline and markdown capability claims honest', () => {
  assert.equal(memoryCapabilityView({}, { gatewayReady: false }).status, '待连接')
  const markdown = memoryCapabilityView({
    ok: true,
    configured: true,
    provider: { key: 'markdown', capabilities: { semanticQuery: false } },
  })
  assert.equal(markdown.label, '本机文件记忆')
  assert.ok(markdown.details.includes('不提供语义检索'))
})

test('surfaces provider synchronization warnings', () => {
  const view = memoryCapabilityView({
    ok: false,
    configured: true,
    warning: 'EverOS unavailable',
    provider: { key: 'evermind', capabilities: { semanticQuery: true } },
  })
  assert.equal(view.state, 'warning')
  assert.equal(view.status, '同步异常')
})
