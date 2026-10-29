import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { CascadeSession } from '../src/voice/cascade/session.mjs'
import { cascadeTestConfig } from './helpers/fake-dashscope.mjs'

function harness({ aligned = false, hold = false, tool = false } = {}) {
  const ws = new EventEmitter()
  ws.OPEN = ws.readyState = 1
  const events = []
  ws.send = raw => events.push(JSON.parse(raw))
  let audio
  let release
  const held = new Promise(resolve => { release = resolve })
  const session = new CascadeSession(ws, {
    cascadeConfig: cascadeTestConfig('ws://unused'),
    adapters: {
      streamChat: async (_config, { onTextDelta }) => {
        onTextDelta('第一句。第二句。')
        return { toolCalls: tool ? [{ id: 'call-1', name: 'test', arguments: '{}' }] : [], finishReason: 'stop' }
      },
      createSynthesizer: (config, handlers) => {
        audio = handlers.onAudio
        return {
          start: async () => {},
          sendText() {},
          finish: async () => {
            audio(Buffer.alloc(config.tts.sampleRate * 2 * 2))
            if (aligned) handlers.onTextBoundary({ textEnd: 4, audioEndMs: 1000 })
            if (hold) await held
          },
          abort() {},
        }
      },
    },
  })
  session.session.playback_tracking = true
  const start = () => session.enqueueResponse({})
  const receipt = (status, played_ms) => session.handleMessage(JSON.stringify({
    type: 'conversation.playback', response_id: events.find(e => e.type === 'response.created').response.id,
    status, played_ms,
  }))
  return { session, events, start, receipt, release, lateAudio: () => audio(Buffer.alloc(48000)) }
}

const settle = () => new Promise(resolve => setImmediate(resolve))

test('generation finished but playback interrupted: next LLM history excludes unheard text', async () => {
  const h = harness({ aligned: true })
  h.start()
  await settle()
  assert.equal(h.session.activeResponse, null)
  h.receipt('cancelled', 1200)
  const message = h.session.buildMessages({}).find(m => m.role === 'assistant')
  assert.ok(message.content.startsWith('第一句。'))
  assert.ok(!message.content.includes('第二句'))
  h.receipt('ended', 2000) // terminal cancellation wins over stale/duplicate end receipts
  assert.equal(h.session.history[0].content, message.content)
  h.session.dispose()
})

test('no alignment retains generated text only in correction diagnostics', async () => {
  const h = harness()
  h.start()
  await settle()
  h.receipt('cancelled', 1200)
  assert.ok(!h.session.history[0].content.includes('第一句'))
  const correction = h.events.filter(e => e.type === 'response.playback_corrected').at(-1)
  assert.equal(correction.generated_text, '第一句。第二句。')
  assert.equal(correction.playback.precision, 'unknown')
  h.session.dispose()
})

test('normal completed playback restores full history, including legacy end receipts', async () => {
  for (const offset of [2000, undefined]) {
    const h = harness()
    h.start()
    await settle()
    h.receipt('ended', offset)
    assert.equal(h.session.history[0].content, '第一句。第二句。')
    h.session.dispose()
  }
})

test('cancel while generating corrects history and rejects late PCM', async () => {
  const h = harness({ aligned: true, hold: true })
  h.start()
  await settle()
  h.receipt('cancelled', 1100)
  assert.equal(h.session.history.length, 1, 'history must be corrected before the cancelled LLM/TTS settles')
  const audioCount = h.events.filter(e => e.type === 'response.audio.delta').length
  h.lateAudio()
  assert.equal(h.events.filter(e => e.type === 'response.audio.delta').length, audioCount)
  h.release()
  await settle()
  assert.equal(h.session.history.length, 1)
  assert.ok(h.session.history[0].content.startsWith('第一句。'))
  assert.ok(!h.session.history[0].content.includes('第二句'))
  h.session.dispose()
})

test('correction preserves tool call structure and rejects malformed offsets', async () => {
  const h = harness({ tool: true })
  h.start()
  await settle()
  h.receipt('cancelled', -5)
  h.receipt('ended', 2000)
  assert.equal(h.session.history[0].content, '第一句。第二句。')
  assert.equal(h.session.history[0].tool_calls[0].id, 'call-1')
  h.session.dispose()
})


test('legacy cancellation after a start receipt remains unknown, not zero playback', async () => {
  const h = harness()
  h.start()
  await settle()
  h.receipt('started', 0)
  h.receipt('cancelled')
  const correction = h.events.filter(e => e.type === 'response.playback_corrected').at(-1)
  assert.equal(correction.playback.playedMs, null)
  assert.ok(!correction.content.includes('语音未播放'))
  h.session.dispose()
})

test('speak-only delivery uses one corrected history entry', async () => {
  const h = harness()
  h.session.enqueueResponse({ cascade_mode: 'speak', content: '任务已完成。' })
  await settle()
  h.receipt('cancelled', 0)
  assert.equal(h.session.history.length, 1)
  assert.ok(!h.session.history[0].content.includes('任务已完成'))
  h.session.dispose()
})


test('provider cancellation immediately removes generated speech assumptions without waiting for a receipt', async () => {
  const h = harness({ hold: true })
  h.start()
  await settle()
  h.session.confirmBargeIn()
  assert.equal(h.session.history.length, 1)
  assert.ok(!h.session.history[0].content.includes('第一句'))
  assert.equal(h.session.interruptedText, '')
  h.release()
  await settle()
  h.session.dispose()
})
