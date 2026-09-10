import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket, { WebSocketServer } from 'ws'
import { startCascadeServer, stopCascadeServer } from '../src/voice/cascade/server.mjs'
import { cascadeTestConfig } from './helpers/fake-dashscope.mjs'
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
async function speechFixture(t, { holdTts = false } = {}) {
  const requests = [], spoken = [], tasks = [], audio = []
  const http = await httpFixture(t, async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: '好的，记下了。' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`)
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
        if (kind === 'asr') event('result-generated', { output: { sentence: { text: '请记住我喜欢茶。', end_time: 200 } } })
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
  send({method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:allowed?'已执行受控任务':'已拒绝'}}}});
  send({id:promptId,result:{stopReason:'end_turn'}});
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
