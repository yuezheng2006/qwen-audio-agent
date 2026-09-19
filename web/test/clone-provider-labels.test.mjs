import test from 'node:test'
import assert from 'node:assert/strict'
import { cloneProviderInfo, cloneProviderOptions } from '../src/clone-provider-labels.js'

test('clone provider labels stay short and keep detection out of the selector', () => {
  const pending = cloneProviderInfo('dashscope')
  assert.equal(pending.label, '通义语音')
  assert.equal(pending.status, '待检测')
  assert.equal(pending.tone, 'neutral')
  assert.equal(pending.label.includes('阿里云'), false)
  assert.equal(pending.status.includes('配置待检测'), false)

  const ready = cloneProviderInfo('fish', { FISH_API_KEY: true })
  assert.equal(ready.label, 'Fish Audio')
  assert.equal(ready.status, '已配置')
  assert.equal(ready.tone, 'ok')

  const missing = cloneProviderInfo('minimax', { MINIMAX_API_KEY: false })
  assert.equal(missing.status, '未配置')
  assert.equal(missing.tone, 'warn')

  const options = cloneProviderOptions(['dashscope', 'fish'], { DASHSCOPE_API_KEY: true })
  assert.deepEqual(options.map(item => item.label), ['通义语音', 'Fish Audio'])
  assert.equal(options[0].hint, undefined)
  assert.equal(options[1].hint, undefined)
})
