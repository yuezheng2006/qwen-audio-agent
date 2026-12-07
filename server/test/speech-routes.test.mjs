import assert from 'node:assert/strict'
import express from 'express'
import test from 'node:test'
import { registerSpeechRoutes } from '../src/app/speech-routes.mjs'

function listen(app) {
  return new Promise(resolve => {
    const server = app.listen(0, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}`,
      close: () => new Promise(done => server.close(done)),
    }))
  })
}

function fixture(access = 'local', { verification = {}, lingKey = '', lingFetch } = {}) {
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    req.identity = { access, ownerId: 'owner' }
    next()
  })
  const calls = []
  const verificationCalls = []
  const service = {
    capabilities: () => ({ providers: ['mock'] }),
    list: () => ({ profiles: [{ id: 'voice-1', label: '测试音色', provider: 'local-audiocpp', remoteId: 'voice-1', status: 'ready', targetModel: 'qwen3-tts', voiceLocator: { type: 'preset-speaker', speaker: 'voice-1' } }] }),
    transcribe: async (_owner, input) => { calls.push(['transcribe', input]); return { status: 'ok', text: '你好' } },
    clone: async (_owner, input) => { calls.push(['clone', input]); return { status: 'ok', profile: { id: 'voice-2' } } },
  }
  registerSpeechRoutes(app, {
    voiceStudioService: service,
    getSpeechConfig: () => ({
      frontendMode: 'cascade',
      wakeWordEnabled: true,
      cascade: {
        stt: {
          provider: 'dashscope',
          model: 'qwen-audio-3.0-asr-flash-streaming',
          apiKey: 'configured-in-test',
        },
      },
    }),
    getSpeechVerification: () => verification,
    recordSpeechVerification: (id, receipt) => verificationCalls.push([id, receipt]),
    platform: 'darwin',
    getStudioTts: () => ({ provider: 'local-audiocpp', model: 'qwen3-tts', voice: 'voice-1', sampleRate: 24000, localModelRuntime: { synthesize: async () => Buffer.from('RIFF') } }),
    synthesizeNarrationFn: async input => { calls.push(['synthesize', input]); return { wav: Buffer.from('RIFF'), report: { duration: 1 } } },
    getLingStudioApiKey: () => lingKey,
    fetchImpl: lingFetch,
  })
  return { calls, verificationCalls, http: listen(app) }
}

test('speech capabilities expose one local protocol and operation set', async () => {
  const { http } = fixture()
  try {
    const server = await http
    const response = await fetch(`${server.url}/api/speech/capabilities`).then(res => res.json())
    assert.equal(response.protocol, 'qwen-audio-agent.speech.v1')
    assert.equal(response.data_policy, 'local_gateway')
    assert.deepEqual(response.operations, { transcribe: true, synthesize: true, clone: true })
    assert.deepEqual(response.foundations.map(item => item.id), [
      'speech.asr',
      'speech.kws',
      'speech.vad',
      'speech.aec',
    ])
    assert.equal(response.foundations[0].state, 'configured')
    assert.equal(response.foundations[0].lifecycle.verified, false)
    assert.equal(response.foundations[1].dataBoundary, 'local')
  } finally { await (await http).close() }
})

test('Ming idea inbox uploads audio to Ling Studio and returns scope plus evidence', async () => {
  let sent
  const { http } = fixture('local', {
    lingKey: 'ling-test-key',
    lingFetch: async (url, options) => {
      sent = { url, options, body: JSON.parse(options.body) }
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        transcript: '先改订单查询，商品卡片先别动。', summary: '先完成订单查询。',
        in_scope: ['订单号查询'], deferred: ['商品卡片调整'], boundaries: [], future_ideas: [],
        open_questions: ['邮箱是否支持查询'], evidence: [{ quote: '商品卡片先别动', decision: '暂缓', reason: '后续明确撤回' }],
      }) } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  try {
    const server = await http
    const response = await fetch(`${server.url}/api/speech/idea-inbox`, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: Buffer.from('RIFF test') })
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.equal(payload.provider, 'ling-studio')
    assert.equal(payload.result.in_scope[0], '订单号查询')
    assert.equal(payload.result.evidence[0].quote, '商品卡片先别动')
    assert.equal(sent.url, 'https://api.ant-ling.com/v1/chat/completions')
    assert.equal(sent.options.headers.authorization, 'Bearer ling-test-key')
    assert.equal(sent.body.model, 'Ming-3.0-audio-flash')
    assert.match(sent.body.messages[1].content[0].audio_url.url, /^data:audio\/wav;base64,/)
  } finally { await (await http).close() }
})

test('Ming idea inbox requires local access and configured credentials', async () => {
  const remote = fixture('remote', { lingKey: 'ling-test-key' })
  try {
    const server = await remote.http
    const response = await fetch(`${server.url}/api/speech/idea-inbox`, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: Buffer.from('RIFF') })
    assert.equal(response.status, 403)
  } finally { await (await remote.http).close() }
  const missing = fixture('local')
  try {
    const server = await missing.http
    const response = await fetch(`${server.url}/api/speech/idea-inbox`, { method: 'POST', headers: { 'content-type': 'audio/wav' }, body: Buffer.from('RIFF') })
    assert.equal(response.status, 503)
  } finally { await (await missing.http).close() }
})

test('speech capabilities expose timestamped probe evidence without inferring verification from configuration', async () => {
  const { http } = fixture('local', {
    verification: {
      'speech.asr': {
        verified: true,
        checkedAt: '2026-10-03T08:00:00.000Z',
        evidence: 'probe://asr/live-audio',
      },
    },
  })
  try {
    const server = await http
    const response = await fetch(`${server.url}/api/speech/capabilities`).then(res => res.json())
    const asr = response.foundations.find(item => item.id === 'speech.asr')
    assert.equal(asr.state, 'verified')
    assert.equal(asr.verifiedAt, '2026-10-03T08:00:00.000Z')
    assert.equal(asr.evidence, 'probe://asr/live-audio')
  } finally { await (await http).close() }
})

test('speech operations enforce local access and preserve provider-neutral payloads', async () => {
  const remote = fixture('remote')
  try {
    const remoteServer = await remote.http
    const response = await fetch(`${remoteServer.url}/api/speech/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: '/tmp/a.wav' }) })
    assert.equal(response.status, 403)
    assert.equal(remote.calls.length, 0)
  } finally { await (await remote.http).close() }

  const { calls, verificationCalls, http } = fixture()
  try {
    const server = await http
    const response = await fetch(`${server.url}/api/speech/transcribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: '/tmp/a.wav', language: 'zh', provider: 'local' }) })
    assert.equal(response.status, 200)
    assert.deepEqual(calls[0], ['transcribe', { source: '/tmp/a.wav', language: 'zh', provider: 'local' }])
    assert.deepEqual(verificationCalls, [[
      'speech.asr',
      { evidence: 'speech-api:transcribe:completed' },
    ]])
    const clone = await fetch(`${server.url}/api/speech/clone`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sample_data_url: 'data:audio/wav;base64,UklGRg==', label: '我的声音' }) }).then(res => res.json())
    assert.equal(clone.status, 'ok')
    assert.equal(calls[1][0], 'clone')
  } finally { await (await http).close() }
})

test('speech synthesize returns audio and accepts JSON output mode', async () => {
  const { calls, http } = fixture()
  try {
    const server = await http
    const response = await fetch(`${server.url}/api/speech/synthesize`, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ text: '你好', profile_id: 'voice-1' }) })
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.equal(payload.status, 'ok')
    assert.equal(payload.protocol, 'qwen-audio-agent.speech.v1')
    assert.equal(Buffer.from(payload.audio_base64, 'base64').toString(), 'RIFF')
    assert.equal(calls[0][0], 'synthesize')
  } finally { await (await http).close() }
})
