import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createVoiceMemTurnContextRetriever,
  normalizeVoiceMemInputMode,
} from '../src/voice/cascade/adapters/voicemem.mjs'

const config = {
  turnContext: {
    provider: 'voicemem',
    url: 'http://127.0.0.1:8765',
    apiKey: 'secret',
    minChars: 3,
  },
}

test('partial retrieval is speculative and final reuses the in-flight result', async () => {
  const requests = []
  let release
  const fetchImpl = async (url, options) => {
    requests.push({ url, options })
    await new Promise(resolve => { release = resolve })
    return new Response(JSON.stringify({
      facts: ['用户喜欢茶'],
      affect: ['用户语气疲惫'],
      voice_style: ['语速放慢，语气温和'],
      voice_profile_id: 'voice-male-cn',
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const provider = createVoiceMemTurnContextRetriever(config, { fetchImpl })
  const turn = provider.openTurn({ sessionId: 'sess_1', turnId: 'turn_1' })
  turn.partial({ text: '我想喝茶' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(requests.length, 1)
  const pending = turn.final({ transcript: '我想喝茶', deadlineMs: 100 })
  release()
  const result = await pending
  assert.deepEqual(result.facts, ['用户喜欢茶'])
  assert.deepEqual(result.affect, ['用户语气疲惫'])
  assert.deepEqual(result.voice, ['语速放慢，语气温和'])
  assert.equal(result.voiceProfileId, 'voice-male-cn')
  assert.equal(requests[0].url, 'http://127.0.0.1:8765/v1/turn/partial')
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    session_id: 'sess_1',
    turn_id: 'turn_1',
    text: '我想喝茶',
  })
  assert.equal(requests[0].options.headers.authorization, 'Bearer secret')
  assert.deepEqual(await turn.final(), result)
})

test('stale partial requests are cancelled and short partials do not query', async () => {
  const calls = []
  const fetchImpl = (_url, { signal }) => {
    calls.push(signal)
    return new Promise(() => {})
  }
  const provider = createVoiceMemTurnContextRetriever(config, { fetchImpl })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '我' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 0)
  turn.partial({ text: '我想喝茶' })
  await new Promise(resolve => setTimeout(resolve, 0))
  turn.partial({ text: '我想喝咖啡' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls.length, 2)
  assert.equal(calls[0].aborted, true)
  turn.cancel()
  assert.equal(calls[1].aborted, true)
})

test('HTTP failure is isolated from the turn', async () => {
  const logs = []
  const provider = createVoiceMemTurnContextRetriever(config, {
    log: message => logs.push(message),
    fetchImpl: async () => new Response('bad', { status: 503 }),
  })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '我想喝茶' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(await turn.final({ transcript: '我想喝茶', deadlineMs: 50 }), null)
  assert.match(logs[0], /HTTP 503/)
})

test('normalizes nested VoiceMem result and omits empty authorization', async () => {
  let request
  const provider = createVoiceMemTurnContextRetriever({
    turnContext: { url: 'http://memory.test/', minChars: 1 },
  }, {
    fetchImpl: async (url, options) => {
      request = { url, options }
      return new Response(JSON.stringify({
        result: {
          left_hits: ['事实'],
          persona: ['关系'],
          rightbrain: ['情绪'],
        },
      }), { status: 200 })
    },
  })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '你好' })
  const result = await turn.final({ deadlineMs: 100 })
  assert.deepEqual(result, {
    facts: ['事实'],
    relationship: ['关系'],
    affect: ['情绪'],
    source: 'voicemem',
  })
  assert.equal(request.url, 'http://memory.test/v1/turn/partial')
  assert.equal(request.options.headers.authorization, undefined)
})

test('duplicate partials do not create duplicate requests and cancel stops the turn', async () => {
  let calls = 0
  const provider = createVoiceMemTurnContextRetriever(config, {
    fetchImpl: async () => {
      calls += 1
      return new Response('{}', { status: 200 })
    },
  })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '重复文本' })
  turn.partial({ text: '重复文本' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls, 1)
  turn.cancel()
  turn.partial({ text: '取消后文本' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(calls, 1)
  assert.equal(await turn.final({ deadlineMs: 10 }), null)
})

test('requires a VoiceMem turn context URL and normalizes audio mode', () => {
  assert.throws(
    () => createVoiceMemTurnContextRetriever({ turnContext: {} }),
    /缺少 CASCADE_TURN_CONTEXT_URL/,
  )
  assert.equal(normalizeVoiceMemInputMode('audio'), 'audio')
  assert.equal(normalizeVoiceMemInputMode('AUDIO'), 'audio')
  assert.equal(normalizeVoiceMemInputMode('text'), 'text')
  assert.equal(normalizeVoiceMemInputMode('unknown'), 'text')
})

test('exposes provider capabilities, snapshots results and supports a custom path', async () => {
  let requestedUrl = ''
  const provider = createVoiceMemTurnContextRetriever({
    turnContext: { url: 'http://memory.test///', partialPath: '/custom', minChars: 1 },
  }, {
    fetchImpl: async url => {
      requestedUrl = url
      return new Response(JSON.stringify({ facts: '单值', source: 'test' }), { status: 200 })
    },
  })
  assert.deepEqual(provider.describe(), {
    protocolVersion: 1,
    key: 'voicemem',
    capabilities: { speculative: true, emotionAware: true },
  })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  assert.equal(turn.snapshot(), null)
  turn.partial({ text: '你好' })
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(requestedUrl, 'http://memory.test/custom')
  assert.deepEqual(turn.snapshot(), {
    facts: ['单值'], relationship: [], affect: [], source: 'test',
  })
})

test('logs non-abort failures and ignores late stale responses', async () => {
  const logs = []
  let firstResolve
  const provider = createVoiceMemTurnContextRetriever(config, {
    log: message => logs.push(message),
    fetchImpl: async (_url, _options) => {
      if (!firstResolve) {
        await new Promise(resolve => { firstResolve = resolve })
        return new Response(JSON.stringify({ facts: ['旧'] }), { status: 200 })
      }
      return new Response(JSON.stringify({ facts: ['新'] }), { status: 200 })
    },
  })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '第一段' })
  await new Promise(resolve => setTimeout(resolve, 0))
  turn.partial({ text: '第二段' })
  await new Promise(resolve => setTimeout(resolve, 0))
  firstResolve()
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(turn.snapshot().facts, ['新'])
  assert.deepEqual(logs, [])
})

test('returns null when a request exceeds the bounded final deadline', async () => {
  const provider = createVoiceMemTurnContextRetriever({
    turnContext: { url: 'http://memory.test', minChars: 1, requestTimeoutMs: 50 },
  }, { fetchImpl: async () => new Promise(() => {}) })
  const turn = provider.openTurn({ sessionId: 's', turnId: 't' })
  turn.partial({ text: '等待' })
  assert.equal(await turn.final({ deadlineMs: 1 }), null)
})
