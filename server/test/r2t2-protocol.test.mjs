import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASR_EOS,
  FRAME_BYTES,
  FRAME_SAMPLES,
  buildR2t2Header,
  detectR2t2Dialect,
  encodeR2t2Frame,
  readR2t2Reply,
  silenceR2t2Pcm,
} from '../../shared/r2t2-protocol.mjs'

test('detects native sidecar versus Youdao relay by path', () => {
  assert.equal(detectR2t2Dialect('ws://127.0.0.1:8272/asr_stream_api_v1'), 'native')
  assert.equal(detectR2t2Dialect('wss://r2t2.youdao.com/asr?t=token'), 'relay')
})

test('native headers carry language, hotwords and optional secret without a baked-in demo key', () => {
  assert.deepEqual(buildR2t2Header('native', {
    requestId: 'req-1',
    language: 'Chinese',
    context: '发送,先别发送',
  }), {
    requestId: 'req-1',
    channels: 1,
    sample_rate: 16000,
    language: 'Chinese',
    use_vad: false,
    context: '发送,先别发送',
  })
  assert.equal(buildR2t2Header('native', { requestId: 'req-2' }).secret_key, undefined)
  assert.equal(buildR2t2Header('relay', {
    requestId: 'req-3',
    context: '待办',
  }).system_prompt, '待办')
})

test('native frames are raw PCM; relay frames wrap NAS2', () => {
  const pcm = Buffer.alloc(FRAME_BYTES, 7)
  assert.deepEqual(encodeR2t2Frame('native', pcm, 3), pcm)
  const relay = encodeR2t2Frame('relay', pcm, 3)
  assert.equal(relay.toString('ascii', 0, 4), 'NAS2')
  assert.equal(relay.readUInt32LE(4), 3)
  assert.equal(relay.readUInt32LE(8), FRAME_SAMPLES)
  assert.deepEqual(relay.subarray(12), pcm)
})

test('native replies concatenate incremental text and keep committed prefixes after reset', () => {
  const state = { text: '' }
  assert.deepEqual(
    readR2t2Reply('native', JSON.stringify({ status: 'success', msg: { text: '先' } }), state),
    { text: '先', partial: '', final: false, committed: true },
  )
  assert.deepEqual(
    readR2t2Reply('native', JSON.stringify({ status: 'success', msg: { text: '别发送', reset: true } }), state),
    { text: '先别发送', partial: '', final: true, committed: true },
  )
  assert.equal(ASR_EOS, 'YOUDAO_ONETIME_ASR_STREAM_EOS')
})

test('relay replies replace with the full prefix and keep mutable partial off the committed text', () => {
  const state = { text: '' }
  const reply = readR2t2Reply('relay', {
    status: 'success',
    msg: { text: '发送', partial: '吧' },
  }, state)
  assert.equal(reply.text, '发送')
  assert.equal(reply.partial, '吧')
  assert.equal(reply.committed, true)
})

test('error payloads fail closed and silence padding matches 500ms of 16 kHz PCM16', () => {
  assert.throws(
    () => readR2t2Reply('native', JSON.stringify({ status: 'error', msg: { msg: '密钥无效' } }), { text: '' }),
    /密钥无效/,
  )
  assert.equal(silenceR2t2Pcm(500).length, 16000)
})
