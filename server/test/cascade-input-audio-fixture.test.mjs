import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { CascadeSession } from '../src/voice/cascade/session.mjs'
import {
  feedPcmFrames,
  loadPcm16Wav,
  mixPcm16,
  tonePcm,
} from './helpers/pcm-wav.mjs'

const cascadeConfig = {
  stt: { provider: 'fake', model: 'fake-stt', apiKey: 'key' },
  llm: { baseUrl: 'http://fake', model: 'fake-llm', apiKey: 'key', maxTokens: 100 },
  tts: {
    provider: 'fake',
    model: 'qwen-audio-3.0-tts-flash',
    voice: 'longanhuan_v3.6',
    apiKey: 'key',
    sampleRate: 24000,
  },
  vad: { threshold: 0.015, minSpeechMs: 100, silenceMs: 300, maxSpeechMs: 12000 },
}

class FakeWs extends EventEmitter {
  constructor() {
    super()
    this.OPEN = 1
    this.readyState = 1
    this.sent = []
  }

  send(raw) {
    this.sent.push(JSON.parse(raw))
  }

  eventsOfType(type) {
    return this.sent.filter(event => event.type === type)
  }
}

class FakeRecognizer {
  constructor({ onPartial } = {}, { finalText = '你好' } = {}) {
    this.onPartial = onPartial
    this.finalText = finalText
    this.audio = []
    this.aborted = false
  }

  async start() {}

  sendAudio(buffer) {
    this.audio.push(Buffer.from(buffer))
  }

  async finish() {
    return this.finalText
  }

  abort() {
    this.aborted = true
  }

  receivedMs(sampleRate = 16000) {
    const bytes = this.audio.reduce((sum, buf) => sum + buf.length, 0)
    return (bytes / 2 / sampleRate) * 1000
  }
}

function makeSession({ finalText = '你好', streamChat } = {}) {
  const ws = new FakeWs()
  const recognizers = []
  const synthesizer = {
    texts: [],
    start: async () => {},
    sendText(text) { this.texts.push(text) },
    finish: async () => {},
    abort() { this.aborted = true },
  }
  const session = new CascadeSession(ws, {
    cascadeConfig,
    adapters: {
      createRecognizer: (_config, handlers) => {
        const recognizer = new FakeRecognizer(handlers, { finalText })
        recognizers.push(recognizer)
        return recognizer
      },
      createSynthesizer: () => synthesizer,
      streamChat: streamChat || (async (_config, { onTextDelta }) => {
        onTextDelta('收到。')
        return { text: '收到。', toolCalls: [], finishReason: 'stop' }
      }),
    },
  })
  return { ws, session, recognizers, synthesizer }
}

function appendFrame(ws, frame) {
  ws.emit('message', JSON.stringify({
    type: 'input_audio_buffer.append',
    audio: frame.toString('base64'),
  }))
}

async function feedPcm(ws, pcm, { paceMs = 0 } = {}) {
  await feedPcmFrames(frame => appendFrame(ws, frame), pcm, { paceMs })
  return pcm.length
}

async function feedFixture(ws, name, options) {
  return feedPcm(ws, loadPcm16Wav(name).pcm, options)
}

async function settle(ms = 30) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

test('fixture WAVs are mono 16 kHz PCM16', () => {
  for (const name of [
    'utterance_a.wav',
    'utterance_b.wav',
    'near_silence.wav',
    'soft_onset.wav',
  ]) {
    const { sampleRate, pcm } = loadPcm16Wav(name)
    assert.equal(sampleRate, 16000)
    assert.ok(pcm.length >= 16000 * 0.5 * 2, `${name} too short`)
    assert.equal(pcm.length % 2, 0)
  }
})

test('mixPcm16 overlays leak audio without wrapping samples', () => {
  const base = Buffer.alloc(4)
  base.writeInt16LE(1000, 0)
  base.writeInt16LE(2000, 2)
  const overlay = Buffer.alloc(4)
  overlay.writeInt16LE(500, 0)
  overlay.writeInt16LE(30000, 2)
  const mixed = mixPcm16(base, overlay, { gain: 0.5 })
  assert.equal(mixed.readInt16LE(0), 1250)
  assert.equal(mixed.readInt16LE(2), 17000)
  const clipped = mixPcm16(base, overlay, { gain: 2 })
  assert.equal(clipped.readInt16LE(2), 32767)
})

test('utterance_a.wav drives a full cascade turn end-to-end', async () => {
  const { ws, session, synthesizer, recognizers } = makeSession({
    finalText: '你好峰哥',
  })
  await feedFixture(ws, 'utterance_a.wav')
  await settle()

  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 1)
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_stopped').length, 1)
  assert.equal(
    ws.eventsOfType('conversation.item.input_audio_transcription.completed')[0]
      .transcript,
    '你好峰哥',
  )
  assert.deepEqual(session.history[0], { role: 'user', content: '你好峰哥' })
  assert.equal(ws.eventsOfType('response.created').length, 1)
  assert.equal(ws.eventsOfType('response.done')[0].response.status, 'completed')
  assert.deepEqual(synthesizer.texts, ['收到。'])
  assert.ok(recognizers[0].receivedMs() > 200)
})

test('near_silence.wav never opens a user turn', async () => {
  const { ws } = makeSession()
  await feedFixture(ws, 'near_silence.wav')
  await settle()
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 0)
  assert.equal(ws.eventsOfType('response.created').length, 0)
})

test('soft_onset.wav keeps quiet lead-in in the recognizer stream', async () => {
  const { ws, recognizers } = makeSession({ finalText: '开场' })
  await feedFixture(ws, 'soft_onset.wav')
  await settle()
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 1)
  // Quiet lead-in + speech should exceed the voiced core alone.
  assert.ok(
    recognizers[0].receivedMs() > 300,
    `expected preroll, got ${recognizers[0].receivedMs()}ms`,
  )
})

test('utterance_b.wav barges in and cancels the active reply', async () => {
  let releaseLlm
  const { ws, recognizers, session } = makeSession({
    finalText: '停下别说了',
    streamChat: (_config, { signal, onTextDelta }) => (
      new Promise((resolve, reject) => {
        onTextDelta('还在说……')
        releaseLlm = resolve
        signal.addEventListener('abort', () => reject(new Error('aborted')))
      })
    ),
  })
  ws.emit('message', JSON.stringify({ type: 'response.create' }))
  await settle()
  assert.equal(ws.eventsOfType('response.created').length, 1)
  session.bargeHoldUntil = 0

  await feedFixture(ws, 'utterance_b.wav')
  await settle()
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 1)
  // Soft barge-in: STT final with ≥4 non-backchannel chars → confirm.
  assert.ok(recognizers.length >= 1)
  assert.equal(ws.eventsOfType('response.done')[0].response.status, 'cancelled')
  releaseLlm?.({ text: '', toolCalls: [], finishReason: 'stop' })
})

test('two fixture utterances produce two distinct transcripts and replies', async () => {
  const texts = ['第一句', '第二句']
  let turn = 0
  const ws = new FakeWs()
  const synthesizer = {
    texts: [],
    start: async () => {},
    sendText(text) { this.texts.push(text) },
    finish: async () => {},
    abort() {},
  }
  const session = new CascadeSession(ws, {
    cascadeConfig,
    adapters: {
      createRecognizer: (_config, handlers) => {
        const finalText = texts[turn] || `turn-${turn}`
        turn += 1
        return new FakeRecognizer(handlers, { finalText })
      },
      createSynthesizer: () => synthesizer,
      streamChat: async (_config, { onTextDelta }) => {
        onTextDelta('好。')
        return { text: '好。', toolCalls: [], finishReason: 'stop' }
      },
    },
  })

  await feedFixture(ws, 'utterance_a.wav')
  await settle()
  await feedFixture(ws, 'utterance_b.wav')
  await settle()

  const completed = ws.eventsOfType(
    'conversation.item.input_audio_transcription.completed',
  )
  assert.deepEqual(completed.map(event => event.transcript), texts)
  assert.equal(ws.eventsOfType('response.created').length, 2)
  assert.equal(ws.eventsOfType('response.done').length, 2)
  assert.deepEqual(
    session.history.filter(item => item.role === 'user').map(item => item.content),
    texts,
  )
})

test('quiet simulated speaker leak on near_silence does not open a turn', async () => {
  const { pcm } = loadPcm16Wav('near_silence.wav')
  const leak = tonePcm({ durationMs: 1200, amplitude: 400, hz: 220 })
  const { ws } = makeSession()
  await feedPcm(ws, mixPcm16(pcm, leak))
  await settle()
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 0)
  assert.equal(ws.eventsOfType('response.created').length, 0)
})

test('utterance_b mixed with simulated TTS leak still cancels the active reply', async () => {
  let releaseLlm
  const { ws, session } = makeSession({
    finalText: '停下别说了',
    streamChat: (_config, { signal, onTextDelta }) => (
      new Promise((resolve, reject) => {
        onTextDelta('还在说……')
        releaseLlm = resolve
        signal.addEventListener('abort', () => reject(new Error('aborted')))
      })
    ),
  })
  ws.emit('message', JSON.stringify({ type: 'response.create' }))
  await settle()
  session.bargeHoldUntil = 0
  const { pcm } = loadPcm16Wav('utterance_b.wav')
  const leak = tonePcm({
    durationMs: 400,
    amplitude: 2500,
    hz: 180,
  })
  await feedPcm(ws, mixPcm16(pcm, leak, { gain: 0.3 }))
  await settle()
  assert.equal(ws.eventsOfType('response.done')[0].response.status, 'cancelled')
  releaseLlm?.({ text: '', toolCalls: [], finishReason: 'stop' })
})

test('reference utterance that matches assistant speech is suppressed as echo', async () => {
  let releaseLlm
  const { ws, session } = makeSession({
    finalText: '你好我在这里',
    streamChat: (_config, { signal, onTextDelta }) => (
      new Promise((resolve, reject) => {
        onTextDelta('你好，我在这里。有什么我可以帮你的吗？')
        releaseLlm = resolve
        signal.addEventListener('abort', () => reject(new Error('aborted')))
      })
    ),
  })
  ws.emit('message', JSON.stringify({ type: 'response.create' }))
  await settle()
  session.bargeHoldUntil = 0
  await feedFixture(ws, 'utterance_b.wav')
  await settle()
  assert.equal(ws.eventsOfType('input_audio_buffer.speech_started').length, 1)
  assert.equal(
    ws.eventsOfType('input_audio_buffer.speech_stopped')[0]?.reason,
    'turn_invalid',
  )
  assert.equal(ws.eventsOfType('response.done').length, 0)
  releaseLlm?.({
    text: '你好，我在这里。有什么我可以帮你的吗？',
    toolCalls: [],
    finishReason: 'stop',
  })
})
