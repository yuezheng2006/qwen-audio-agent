import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_EXAMPLES, CONVERSATION_LIMITS, agentExperienceStatus } from '../src/agent-experience.js'
import { readFileSync } from 'node:fs'

test('agent experience distinguishes gateway readiness from unconfigured and failed local agents', () => {
  assert.deepEqual(agentExperienceStatus({ gatewayReady: false, backend: { ready: true }, voiceConnectionState: 'unavailable' }), { gateway: '未连接', agent: '待连接', voice: '连接异常' })
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { enabled: false, ready: true } }).agent, '未配置')
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { status: 'failed' } }).agent, '启动失败')
  assert.equal(agentExperienceStatus({ gatewayReady: true, backend: { ready: true } }).agent, '已就绪')
})

test('agent examples contain editable prompts covering conversation files memory knowledge and service workflow', () => {
  assert.deepEqual(AGENT_EXAMPLES.map(item => item.id), ['continue', 'files', 'memory', 'knowledge', 'service'])
  assert.equal(new Set(AGENT_EXAMPLES.map(item => item.title)).size, 5)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'files').text, /确认后再修改文件/)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'knowledge').text, /引用来源/)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'memory').text, /还记得哪些沟通偏好/)
  assert.match(AGENT_EXAMPLES.find(item => item.id === 'service').text, /等我明确同意后再办理/)
})

test('conversation empty stage keeps the caption and moves extras into the guide', () => {
  assert.match(CONVERSATION_LIMITS, /打断可用不等于已验收全双工/)
  const panel = readFileSync(new URL('../src/AgentExperiencePanel.jsx', import.meta.url), 'utf8')
  assert.match(panel, /点按麦克风开始说话/)
  assert.match(panel, /voiceConnectionState !== 'occupied'/)
  assert.match(panel, /对话说明/)
  assert.match(panel, /长期记忆/)
  assert.doesNotMatch(panel, /样本与演示/)
  assert.doesNotMatch(panel, /CAPABILITY_ENTRIES/)
  assert.doesNotMatch(panel, /onOpenDemos/)
})
