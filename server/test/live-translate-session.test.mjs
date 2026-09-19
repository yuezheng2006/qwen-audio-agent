import { EventEmitter } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import { LiveTranslateSession } from '../src/voice/translate/session.mjs'

class FakeSocket extends EventEmitter {
  constructor() {
    super()
    this.readyState = 1
    this.sent = []
  }

  send(data) {
    this.sent.push(JSON.parse(String(data)))
  }

  close() {
    this.readyState = 3
    this.emit('close')
  }
}

function events(ws, type) {
  return ws.sent.filter(item => item.type === type)
}

async function flush(session) {
  await session.work
  await new Promise(resolve => setImmediate(resolve))
  await session.work
}

function mockAdapters({
  transcript = 'one two three four five six seven',
  translation = 'uno dos tres cuatro cinco seis siete',
} = {}) {
  const spoken = []
  const recognizers = []
  return {
    spoken,
    recognizers,
    adapters: {
      createVad: () => ({ push() {}, reset() {} }),
      createRecognizer: (_config, handlers = {}) => {
        recognizers.push(handlers)
        return {
          async start() {},
          sendAudio() {},
          async finish() {
            handlers.onPartial?.(transcript)
            return transcript
          },
          abort() {},
        }
      },
      streamChat: async (_config, { onTextDelta } = {}) => {
        onTextDelta?.(translation)
        return { text: translation, toolCalls: [], finishReason: 'stop' }
      },
      createSynthesizer: (_config, { onAudio } = {}) => ({
        async start() {},
        sendText(text) { spoken.push(text) },
        async finish() { onAudio?.(Buffer.from([0, 0, 1, 0])) },
        abort() {},
      }),
    },
  }
}

test('fast tap session translates a committed fragment and speaks it', async () => {
  const ws = new FakeSocket()
  const { adapters, spoken } = mockAdapters({
    transcript: 'hello there everyone',
    translation: 'hola a todos',
  })
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters,
    log: () => {},
  })
  assert.equal(events(ws, 'session.created').length, 1)
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: {
      listen: 'tap',
      pacing: 'fast',
      sourceLanguage: 'en',
      targetLanguage: 'es',
      output: 'voice',
    },
  }))
  assert.equal(events(ws, 'session.updated')[0].session.knobs.chunking, 'live')
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  ws.emit('message', JSON.stringify({ type: 'audio.append', audio: Buffer.from([0, 0]).toString('base64') }))
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await flush(session)
  assert.ok(events(ws, 'source.committed').length >= 1)
  assert.equal(events(ws, 'translation.committed')[0].text, 'hola a todos')
  assert.deepEqual(spoken, ['hola a todos'])
  assert.equal(events(ws, 'audio.delta').length, 1)
  assert.equal(events(ws, 'audio.done').length, 1)
})

test('end of turn still translates each Chinese sentence', async () => {
  const ws = new FakeSocket()
  const { adapters } = mockAdapters({
    transcript: '有这种好事，我必须赶紧通知大家。看它的效果到底怎么样？牛奶',
    translation: 'ok',
  })
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters,
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: {
      listen: 'tap',
      pacing: 'balanced',
      output: 'text',
      sourceLanguage: 'zh-CN',
      targetLanguage: 'en',
    },
  }))
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await flush(session)
  assert.deepEqual(
    events(ws, 'source.committed').map(item => item.text),
    ['有这种好事，我必须赶紧通知大家。', '看它的效果到底怎么样？', '牛奶'],
  )
  assert.equal(events(ws, 'translation.committed').length, 3)
})

test('NONE translations skip TTS', async () => {
  const ws = new FakeSocket()
  const { adapters, spoken } = mockAdapters({
    transcript: 'um',
    translation: 'NONE',
  })
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters,
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: { listen: 'tap', pacing: 'whole', sourceLanguage: 'en', targetLanguage: 'zh-CN' },
  }))
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await flush(session)
  assert.equal(events(ws, 'source.committed').length, 1)
  assert.equal(events(ws, 'translation.committed').length, 0)
  assert.deepEqual(spoken, [])
})

test('text-only output does not synthesize', async () => {
  const ws = new FakeSocket()
  const { adapters, spoken } = mockAdapters({
    transcript: 'good morning everyone here',
    translation: '大家早上好',
  })
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters,
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: {
      listen: 'tap',
      pacing: 'whole',
      output: 'text',
      sourceLanguage: 'en',
      targetLanguage: 'zh-CN',
    },
  }))
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await flush(session)
  assert.equal(events(ws, 'translation.committed')[0].text, '大家早上好')
  assert.deepEqual(spoken, [])
  assert.equal(events(ws, 'audio.delta').length, 0)
})

test('always-listen speaks once after the source turn and hints English ASR', async () => {
  const ws = new FakeSocket()
  const { adapters, spoken, recognizers } = mockAdapters({
    transcript: 'excuse me can you tell me how',
    translation: '不好意思，你能告诉我怎么走吗',
  })
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters,
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: {
      listen: 'always',
      pacing: 'whole',
      sourceLanguage: 'en',
      targetLanguage: 'zh-CN',
      output: 'voice',
    },
  }))
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  assert.deepEqual(recognizers[0].languageHints, ['en'])
  ws.emit('message', JSON.stringify({ type: 'audio.append', audio: Buffer.from([0, 0]).toString('base64') }))
  assert.deepEqual(spoken, [])
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await flush(session)
  await flush(session)
  assert.equal(events(ws, 'translation.committed').length, 1)
  assert.deepEqual(spoken, ['不好意思，你能告诉我怎么走吗'])
})

test('tap session does not start a new utterance while TTS holds the mic', async () => {
  const ws = new FakeSocket()
  let finish
  const gate = new Promise(resolve => { finish = resolve })
  const spoken = []
  const session = new LiveTranslateSession(ws, {
    cascadeConfig: { llm: {}, tts: { sampleRate: 24000 }, vad: {}, translateEchoGuardMs: 0 },
    adapters: {
      createVad: () => ({ push() {}, reset() {} }),
      createRecognizer: (_config, { onPartial } = {}) => ({
        async start() {},
        sendAudio() {},
        async finish() {
          onPartial?.('hello there everyone today')
          return 'hello there everyone today'
        },
        abort() {},
      }),
      streamChat: async (_config, { onTextDelta } = {}) => {
        onTextDelta?.('你好')
        return { text: '你好', toolCalls: [], finishReason: 'stop' }
      },
      createSynthesizer: () => ({
        async start() {},
        sendText(text) { spoken.push(text) },
        async finish() { await gate },
        abort() {},
      }),
    },
    log: () => {},
  })
  ws.emit('message', JSON.stringify({
    type: 'session.update',
    session: { listen: 'tap', pacing: 'whole', sourceLanguage: 'en', targetLanguage: 'zh-CN' },
  }))
  ws.emit('message', JSON.stringify({ type: 'input.start' }))
  ws.emit('message', JSON.stringify({ type: 'input.stop' }))
  await Promise.race([
    new Promise(resolve => {
      const timer = setInterval(() => {
        if (session.holdInput) {
          clearInterval(timer)
          resolve()
        }
      }, 5)
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('TTS did not hold input')), 1000)),
  ])
  assert.equal(session.holdInput, true)
  session.handleSpeechStart()
  assert.equal(session.utterance, null)
  finish()
  await flush(session)
  assert.deepEqual(spoken, ['你好'])
  assert.equal(session.holdInput, false)
})