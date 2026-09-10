import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_EXAMPLES, agentExperienceStatus } from '../src/agent-experience.js'

test('agent experience distinguishes gateway readiness from unconfigured and failed local agents', () => {
  assert.deepEqual(agentExperienceStatus({ gatewayReady: false, backend: { ready: true }, voiceConnectionState: 'unavailable' }), { gateway: '未连接', agent: '待连接', voice: '连接异常' })
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { enabled: false, ready: true } }).agent, '未配置')
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { status: 'failed' } }).agent, '启动失败')
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { ready: true } }).agent, '已就绪')
})

test('agent examples contain editable prompts covering conversation files memory and knowledge', () => {
  assert.deepEqual(AGENT_EXAMPLES.map(item => item.id), ['continue', 'files', 'memory', 'knowledge'])
  assert.equal(new Set(AGENT_EXAMPLES.map(item => item.title)).size, 4)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'files').text, /确认后再修改文件/)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'knowledge').text, /引用来源/)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'memory').text, /记忆能力不可用/)
})
