import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket, { WebSocketServer } from 'ws'
import { startCascadeServer, stopCascadeServer } from '../src/voice/cascade/server.mjs'
import { cascadeTestConfig } from './helpers/fake-dashscope.mjs'
import { feedPcmFrames, loadPcm16Wav } from './helpers/pcm-wav.mjs'
import { AcpProcessClient } from '../src/agent/acp-process-client.mjs'
import { VoiceMemTurnContextRetriever } from '../src/voice/cascade/adapters/voicemem.mjs'
import { createLocalKnowledgeProvider } from '../src/knowledge/local-provider.mjs'
import { GatewayClientProtocolSession } from '../src/transport/gateway-client-protocol-session.mjs'
import { GatewayClientReplayBuffer } from '../src/transport/gateway-client-replay-buffer.mjs'
import { GatewayClientCapability, GatewayClientProtocolEvent, createGatewaySessionHello } from '../../shared/gateway-client-protocol.mjs'

async function httpFixture(t, handler) {
  const server = createServer(handler)
  const connections = new Set()
  server.on('connection', socket => { connections.add(socket); socket.once('close', () => connections.delete(socket)) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => { for (const connection of connections) connection.destroy(); server.closeAllConnections(); server.close(resolve) }))
  return { server, url: `http://127.0.0.1:${server.address().port}` }
}
function socket(t, url) {
  const ws = new WebSocket(url)
  const events = []
  const waiters = new Set()
  ws.on('message', raw => { const event = JSON.parse(raw); events.push(event); for (const notify of waiters) notify() })
  t.after(() => ws.terminate())
  return {
    ws, events, send: event => ws.send(JSON.stringify(event)),
    wait: (type, predicate = () => true) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiters.delete(check); reject(new Error(`Missing ${type}: ${events.map(e => e.type).join(',')}`)) }, 4000)
      function check() { const found = events.find(event => event.type === type && predicate(event)); if (found) { clearTimeout(timer); waiters.delete(check); resolve(found) } }
      waiters.add(check); check()
    }),
  }
}
async function speechFixture(t, {
  holdTts = false,
  asrText = '请记住我喜欢茶。',
  llmText = '好的，记下了。',
} = {}) {
  const requests = [], spoken = [], tasks = [], audio = []
  const http = await httpFixture(t, async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: llmText }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)
  })
  const wss = new WebSocketServer({ server: http.server })
  t.after(() => { for (const ws of wss.clients) ws.terminate(); wss.close() })
  wss.on('connection', ws => {
    let kind, id
    const event = (name, payload = {}) => ws.send(JSON.stringify({ header: { event: name, task_id: id }, payload }))
    ws.on('message', (raw, binary) => {
      if (binary) { audio.push(Buffer.from(raw)); return }
      const message = JSON.parse(raw); id = message.header.task_id
      if (message.header.action === 'run-task') { kind = message.payload.task; tasks.push(kind); event('task-started') }
      if (message.header.action === 'continue-task') { spoken.push(message.payload.input.text); ws.send(Buffer.from([1, 0, 2, 0]), { binary: true }) }
      if (message.header.action === 'finish-task') {
        if (kind === 'asr') event('result-generated', { output: { sentence: { text: asrText, end_time: 200 } } })
        if (kind !== 'tts' || !holdTts) event('task-finished')
      }
    })
  })
  const config = cascadeTestConfig(http.url.replace('http:', 'ws:'), { llm: { baseUrl: http.url } })
  const url = await startCascadeServer({ cascadeConfig: config, log: () => {} })
  t.after(() => stopCascadeServer())
  const peer = socket(t, url)
  await peer.wait('session.created')
  return { ...peer, requests, spoken, tasks, audio }
}
function speak(peer) {
  for (let frame = 0; frame < 30; frame++) {
    const pcm = Buffer.alloc(640)
    for (let i = 0; i < 320; i++) pcm.writeInt16LE(frame < 10 ? (i % 2 ? -3000 : 3000) : 0, i * 2)
    peer.send({ type: 'input_audio_buffer.append', audio: pcm.toString('base64') })
  }
}

async function speakWav(peer, name) {
  const { pcm } = loadPcm16Wav(name)
  await feedPcmFrames(
    frame => peer.send({
      type: 'input_audio_buffer.append',
      audio: frame.toString('base64'),
    }),
    pcm,
    { paceMs: Number(process.env.CASCADE_REFERENCE_PACE_MS || 0) },
  )
}

test('loopback cascade carries PCM through real ASR, LLM and TTS transports', { timeout: 10000 }, async t => {
  const peer = await speechFixture(t)
  speak(peer)
  const done = await peer.wait('response.done')
  assert.equal(done.response.status, 'completed')
  assert.equal((await peer.wait('conversation.item.input_audio_transcription.completed')).transcript, '请记住我喜欢茶。')
  assert.deepEqual(peer.tasks, ['asr', 'tts'])
  assert.ok(peer.audio.length > 0)
  assert.match(peer.requests[0].messages.at(-1).content, /喜欢茶/)
  assert.equal(peer.spoken.join(''), '好的，记下了。')
  assert.deepEqual(Buffer.from((await peer.wait('response.audio.delta')).delta, 'base64'), Buffer.from([1, 0, 2, 0]))
})

function percentile(values, p) {
  const sorted = [...values].filter(value => Number.isFinite(value)).sort((a, b) => a - b)
  if (!sorted.length) return null
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]
}

function summarize(values) {
  const samples = values.filter(value => Number.isFinite(value))
  return {
    n: samples.length,
    min: samples.length ? Math.min(...samples) : null,
    p50: percentile(samples, 50),
    p95: percentile(samples, 95),
    max: samples.length ? Math.max(...samples) : null,
  }
}

test('records loopback cascade first-audio timing without claiming hardware duplex', { timeout: 30000 }, async t => {
  const peer = await speechFixture(t)
  const turns = []
  const asrFinalizedMs = []
  for (let i = 0; i < 5; i += 1) {
    const mark = peer.events.length
    const sentAt = Date.now()
    speak(peer)
    const audio = await peer.wait(
      'response.audio.delta',
      event => peer.events.indexOf(event) >= mark,
    )
    const done = await peer.wait(
      'response.done',
      event => peer.events.indexOf(event) >= mark,
    )
    const timingEvents = peer.events.filter(event => (
      event.type === 'cascade.timing' && peer.events.indexOf(event) >= mark
    ))
    const timing = Object.fromEntries(
      timingEvents
        .filter(event => !event.response_id || event.response_id === (audio.response_id || done.response?.id))
        .map(event => [event.name, event.ms]),
    )
    const asr = timingEvents.find(event => event.name === 'asr_finalized')
    if (Number.isFinite(asr?.ms)) asrFinalizedMs.push(asr.ms)
    turns.push({
      firstAudioMs: Date.now() - sentAt,
      responseStatus: done.response.status,
      timing,
      asrFinalizedMs: asr?.ms ?? null,
    })
    assert.equal(done.response.status, 'completed')
    assert.ok(Number.isFinite(turns.at(-1).firstAudioMs))
  }

  peer.ws.terminate()
  stopCascadeServer()

  const cancelPeer = await speechFixture(t, { holdTts: true })
  const cancelMark = cancelPeer.events.length
  cancelPeer.send({
    type: 'response.create',
    response: { cascade_mode: 'speak', content: '正在朗读。' },
  })
  await cancelPeer.wait(
    'response.audio.delta',
    event => cancelPeer.events.indexOf(event) >= cancelMark,
  )
  const cancelAt = Date.now()
  cancelPeer.send({ type: 'response.cancel' })
  const cancelled = await cancelPeer.wait(
    'response.done',
    event => event.response.status === 'cancelled',
  )
  const cancelMs = Date.now() - cancelAt
  assert.equal(cancelled.response.status, 'cancelled')

  const report = {
    measuredAt: new Date().toISOString(),
    boundary: '本机 loopback：真实级联 WebSocket、VAD、生产 ASR/TTS 适配器与 LLM SSE，供应商是夹具协议服务器。PCM 按帧一次注入、不是实时录音，所以 VAD 静音窗口不会变成墙上时钟。数字是网关收到首包 PCM 的时间，不是麦克风、扬声器、AEC 或云模型延迟，不能当作全双工验收。',
    turns,
    firstAudioMs: summarize(turns.map(turn => turn.firstAudioMs)),
    ttsFirstByteMs: summarize(turns.map(turn => turn.timing.tts_first_byte)),
    llmFirstTokenMs: summarize(turns.map(turn => turn.timing.llm_first_token)),
    asrFinalizedMs: summarize(asrFinalizedMs),
    cancelToDoneMs: cancelMs,
  }
  const output = resolve(dirname(fileURLToPath(import.meta.url)), '../../.test-results/lingora')
  await mkdir(output, { recursive: true })
  await writeFile(resolve(output, 'cascade-loopback-timing.json'), `${JSON.stringify(report, null, 2)}\n`)
  const line = (label, stats) => (
    `| ${label} | ${stats.n} | ${stats.min} | ${stats.p50} | ${stats.p95} | ${stats.max} |`
  )
  await writeFile(resolve(output, 'cascade-loopback-timing.md'), [
    '# 级联 loopback 时延（2026-09-15）',
    '',
    report.boundary,
    '',
    '| 指标 | n | min | p50 | p95 | max |',
    '|---|---:|---:|---:|---:|---:|',
    line('发送完 PCM → 网关首个 audio.delta（含 VAD 静音）', report.firstAudioMs),
    line('停口 → ASR final', report.asrFinalizedMs),
    line('response 开始 → llm_first_token', report.llmFirstTokenMs),
    line('response 开始 → tts_first_byte', report.ttsFirstByteMs),
    `| response.cancel → response.done cancelled | 1 | ${cancelMs} | ${cancelMs} | ${cancelMs} | ${cancelMs} |`,
    '',
    '硬件全双工、回声误打断、真人抢话需要本机开麦实测；设置里的语音诊断日志可导出 playback.started。',
    '',
  ].join('\n'))
  assert.equal(report.firstAudioMs.n, 5)
  assert.ok(report.ttsFirstByteMs.n >= 1)
})

test('records reference-audio loopback first-audio and barge-in without a microphone', { timeout: 30000 }, async t => {
  const turnPeer = await speechFixture(t)
  const sentAt = Date.now()
  await speakWav(turnPeer, 'utterance_a.wav')
  const audio = await turnPeer.wait('response.audio.delta')
  const done = await turnPeer.wait('response.done')
  const firstAudioMs = Date.now() - sentAt
  assert.equal(done.response.status, 'completed')
  assert.equal(
    (await turnPeer.wait('conversation.item.input_audio_transcription.completed')).transcript,
    '请记住我喜欢茶。',
  )
  assert.ok(audio.delta)
  turnPeer.ws.terminate()
  stopCascadeServer()

  const bargePeer = await speechFixture(t, { holdTts: true, asrText: '停下别说了' })
  bargePeer.send({
    type: 'response.create',
    response: { cascade_mode: 'speak', content: '正在朗读。' },
  })
  await bargePeer.wait('response.audio.delta')
  const bargeAt = Date.now()
  await speakWav(bargePeer, 'utterance_b.wav')
  const cancelled = await bargePeer.wait(
    'response.done',
    event => event.response.status === 'cancelled',
  )
  const bargeInMs = Date.now() - bargeAt
  assert.equal(cancelled.response.status, 'cancelled')
  bargePeer.ws.terminate()
  stopCascadeServer()

  const echoPeer = await speechFixture(t, { holdTts: true, asrText: '正在朗读' })
  echoPeer.send({
    type: 'response.create',
    response: { cascade_mode: 'speak', content: '正在朗读。' },
  })
  await echoPeer.wait('response.audio.delta')
  await speakWav(echoPeer, 'utterance_b.wav')
  await new Promise(resolve => setTimeout(resolve, 400))
  assert.equal(echoPeer.events.some(event => (
    event.type === 'response.done' && event.response.status === 'cancelled'
  )), false)
  assert.ok(echoPeer.events.some(event => (
    event.type === 'input_audio_buffer.speech_stopped' && event.reason === 'turn_invalid'
  )))

  const report = {
    measuredAt: new Date().toISOString(),
    boundary: '参考音自动化：16 kHz 单声道 fixture WAV 按 20ms 帧注入真实级联 WebSocket，不需要麦克风。ASR/LLM/TTS 是夹具协议服务器，转写文本是脚本而不是对 WAV 的真实识别。默认一次灌完帧，VAD 按样本时长累计，不是墙上时钟。不能当作硬件全双工或 CoreAudio AEC 验收。本机可用 CASCADE_REFERENCE_PACE_MS=20 按帧实时喂入。',
    fixtures: ['utterance_a.wav', 'utterance_b.wav'],
    firstAudioMs,
    bargeInToCancelMs: bargeInMs,
    echoSuppressed: true,
  }
  const output = resolve(dirname(fileURLToPath(import.meta.url)), '../../.test-results/lingora')
  await mkdir(output, { recursive: true })
  await writeFile(resolve(output, 'cascade-reference-audio.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(resolve(output, 'cascade-reference-audio.md'), [
    '# 参考音自动化（无麦克风）',
    '',
    report.boundary,
    '',
    '| 场景 | 参考音 | 结果 |',
    '|---|---|---|',
    `| 完整一轮 → 首个 audio.delta | utterance_a.wav | ${firstAudioMs} ms |`,
    `| TTS 播放中抢话 → cancelled | utterance_b.wav | ${bargeInMs} ms |`,
    '| 转写与助手语音重叠 → 当回声抑制 | utterance_b.wav | 未取消 |',
    '',
  ].join('\n'))
})

test('loopback cancellation terminates active speech and permits a new response', { timeout: 10000 }, async t => {
  const peer = await speechFixture(t, { holdTts: true })
  peer.send({ type: 'response.create', response: { cascade_mode: 'speak', content: '正在朗读。' } })
  const firstAudio = await peer.wait('response.audio.delta')
  peer.send({ type: 'response.cancel' })
  const cancelled = await peer.wait('response.done')
  assert.equal(cancelled.response.status, 'cancelled')
  peer.send({ type: 'response.create', response: { cascade_mode: 'speak', content: '新的回答。', modalities: ['text'] } })
  const next = await peer.wait('response.done', e => e.response.id !== cancelled.response.id)
  assert.equal(next.response.status, 'completed')
  assert.equal(peer.events.filter(e => e.type === 'response.audio.delta' && e.response_id === firstAudio.response_id).length, 1)
})

const agentSource = `
const readline = require('node:readline');
const send = value => process.stdout.write(JSON.stringify({jsonrpc:'2.0', ...value})+'\\n');
let promptId;
readline.createInterface({input:process.stdin}).on('line', line => {
 const m = JSON.parse(line);
 if (m.method === 'initialize') send({id:m.id,result:{protocolVersion:m.params.protocolVersion,agentInfo:{name:'isolated-fixture',version:'1'},agentCapabilities:{}}});
 else if (m.method === 'session/new') send({id:m.id,result:{sessionId:'fixture-session'}});
 else if (m.method === 'session/prompt') {
  promptId=m.id;
  send({id:'permission-1',method:'session/request_permission',params:{sessionId:m.params.sessionId,toolCall:{toolCallId:'write-1',title:'Write fixture output',kind:'edit',status:'pending'},options:[{optionId:'allow',name:'Allow once',kind:'allow_once'},{optionId:'reject',name:'Reject',kind:'reject_once'}]}});
 } else if (m.id === 'permission-1') {
  const allowed=m.result?.outcome?.optionId === 'allow';
  // One write reproduces the final chunk and completion arriving in one read.
  const messages = [
   {method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:allowed?'已执行受控任务':'已拒绝'}}}},
   {id:promptId,result:{stopReason:'end_turn'}}
  ];
  process.stdout.write(messages.map(value => JSON.stringify({jsonrpc:'2.0', ...value})+'\\n').join(''));
 }
});`
async function processFixture(t, onPermission) {
  const root = await mkdtemp(join(tmpdir(), 'lingora-acp-integration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const client = new AcpProcessClient({ label: 'Isolated fixture', command: process.execPath, args: ['-e', agentSource], cwd: root, env: { PATH: process.env.PATH, HOME: root }, onPermission })
  t.after(() => client.close())
  return { client, root }
}

test('local Agent performs initialize, session, permission and streamed result over child stdio', { timeout: 10000 }, async t => {
  const permissions = []
  const { client, root } = await processFixture(t, (request, context) => {
    permissions.push({ request, owner: context.session.ownerId })
    return { outcome: { outcome: 'selected', optionId: 'allow' } }
  })
  const session = await client.newSession({ cwd: root, ownerId: 'test-owner' })
  const result = await client.prompt(session.sessionId, '完成受控任务')
  assert.equal(client.agentInfo.name, 'isolated-fixture')
  assert.equal(result.content, '已执行受控任务')
  assert.equal(result.response.stopReason, 'end_turn')
  assert.equal(permissions.length, 1)
  assert.equal(permissions[0].owner, 'test-owner')
  assert.equal(permissions[0].request.toolCall.toolCallId, 'write-1')
})

test('local Agent permission rejection crosses child stdio without authorizing the tool', { timeout: 10000 }, async t => {
  const { client, root } = await processFixture(t, () => ({ outcome: { outcome: 'selected', optionId: 'reject' } }))
  const session = await client.newSession({ cwd: root })
  assert.equal((await client.prompt(session.sessionId, '请求写入')).content, '已拒绝')
})

test('VoiceMem uses loopback HTTP and keeps context scoped to the current turn', { timeout: 10000 }, async t => {
  const calls = []
  const { url } = await httpFixture(t, async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    calls.push({ path: req.url, body: JSON.parse(body) })
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ facts: ['用户喜欢茶'], affect: ['平静'] }))
  })
  const retriever = new VoiceMemTurnContextRetriever({ turnContext: { url, minChars: 2, deadlineMs: 1000 } })
  const turn = retriever.openTurn({ sessionId: 'session-1', turnId: 'turn-1' })
  turn.partial({ text: '喜欢茶' })
  assert.deepEqual((await turn.final()).facts, ['用户喜欢茶'])
  assert.deepEqual(calls, [{ path: '/v1/turn/partial', body: { session_id: 'session-1', turn_id: 'turn-1', text: '喜欢茶' } }])
  turn.cancel()
  assert.equal(await turn.final(), null)
  const next = retriever.openTurn({ sessionId: 'session-1', turnId: 'turn-2' })
  assert.equal(await next.final(), null)
  next.cancel()
})

test('local knowledge rebuilds from isolated Markdown and separates knowledge bases', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lingora-knowledge-integration-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'tea.md'), '# 茶\n\n用户喜欢普洱茶。\n')
  const first = createLocalKnowledgeProvider({ knowledgeDir: root })
  first.ingest()
  assert.match(first.search('普洱茶')[0].content, /普洱茶/)
  await writeFile(join(root, 'tea.md'), '# 茶\n\n用户现在喜欢龙井茶。\n')
  const restarted = createLocalKnowledgeProvider({ knowledgeDir: root })
  assert.match(restarted.search('龙井茶')[0].content, /龙井茶/)
  assert.deepEqual(restarted.search('龙井茶', { kbId: 'other' }), [])
  assert.equal(restarted.health().sourceCount, 1)
})

test('Gateway protocol replays missed tasks across real WebSocket connections', { timeout: 10000 }, async t => {
  const { server, url } = await httpFixture(t, (_req, res) => res.end())
  const wss = new WebSocketServer({ server })
  t.after(() => { for (const ws of wss.clients) ws.terminate(); wss.close() })
  const replayBuffer = new GatewayClientReplayBuffer()
  let connection = 0
  wss.on('connection', ws => {
    const ordinal = ++connection
    const session = new GatewayClientProtocolSession({ sessionId: 'recovery-session', replayBuffer })
    ws.on('message', raw => {
      const result = session.receive(JSON.parse(raw))
      if (result.reply) ws.send(JSON.stringify(result.reply))
      if (ordinal === 1 && JSON.parse(raw).type === GatewayClientProtocolEvent.SESSION_HELLO) {
        ws.send(JSON.stringify(session.encode({ type: 'task.running', task: { id: 'task-1' } })))
        session.encode({ type: 'task.progress', task: { id: 'task-1' }, message: 'missed while offline' })
      }
    })
  })
  const hello = id => createGatewaySessionHello({ eventId: `hello-${id}`, clientInstanceId: 'stable-client', capabilities: [GatewayClientCapability.SESSION_REPLAY] })
  const first = socket(t, url.replace('http:', 'ws:'))
  await once(first.ws, 'open'); first.send(hello(1))
  const running = await first.wait('task.running')
  first.ws.close(); await once(first.ws, 'close')
  const second = socket(t, url.replace('http:', 'ws:'))
  await once(second.ws, 'open'); second.send(hello(2))
  second.send({ type: GatewayClientProtocolEvent.SESSION_REPLAY, event_id: 'replay-1', after_sequence: running.sequence, limit: 50 })
  const replay = await second.wait(GatewayClientProtocolEvent.SESSION_REPLAY_RESULT)
  assert.deepEqual(replay.events.map(e => e.sequence), [running.sequence + 1])
  assert.equal(replay.events[0].type, 'task.progress')
  assert.equal(replay.has_more, false)
})
