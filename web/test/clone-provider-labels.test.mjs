import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cloneModelLabel,
  cloneModelOptions,
  cloneProviderInfo,
  cloneProviderOptions,
  dataBoundaryCopy,
  resolveCloneModel,
} from '../src/clone-provider-labels.js'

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

test('clone models are short selectable options per service', () => {
  assert.deepEqual(cloneModelOptions('dashscope').map(item => item.label), ['Flash', 'Plus'])
  assert.deepEqual(cloneModelOptions('dashscope').map(item => item.value), [
    'qwen-audio-3.0-tts-flash',
    'qwen-audio-3.0-tts-plus',
  ])
  assert.equal(resolveCloneModel('dashscope', ''), 'qwen-audio-3.0-tts-flash')
  assert.equal(resolveCloneModel('dashscope', 'plus'), 'qwen-audio-3.0-tts-plus')
  assert.equal(cloneModelLabel('dashscope', 'qwen-audio-3.0-tts-plus'), 'Plus')

  assert.deepEqual(cloneModelOptions('fish').map(item => item.label), ['S2.1 免费', 'S2.1', 'S2', 'S1'])
  assert.equal(resolveCloneModel('fish', 'qwen-audio-3.0-tts-flash'), 's2.1-pro-free')
  assert.equal(resolveCloneModel('fish', 's2.1-pro'), 's2.1-pro')

  assert.deepEqual(cloneModelOptions('minimax').map(item => [item.value, item.label]), [
    ['speech-02-turbo', 'Turbo'],
  ])
  assert.equal(resolveCloneModel('listenhub', ''), 'flowtts')
  assert.equal(cloneModelLabel('listenhub', 'flowtts'), 'FlowTTS')

  const custom = cloneModelOptions('dashscope', 'custom-tts')
  assert.equal(custom.at(-1).value, 'custom-tts')
  assert.equal(resolveCloneModel('dashscope', 'custom-tts'), 'custom-tts')
})

test('data boundary copy is explicit about audio leaving the device', () => {
  assert.equal(dataBoundaryCopy('local').label, '音频留在本机')
  assert.equal(dataBoundaryCopy('remote-explicit').label, '录音会离开本机')
  assert.equal(dataBoundaryCopy('remote-explicit').tone, 'warn')
})
