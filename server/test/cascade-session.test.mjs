import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { CascadeSession } from '../src/voice/cascade/session.mjs'

const cascadeConfig = {
  stt: { provider: 'fake', model: 'fake-stt', apiKey: 'key' },
  llm: { baseUrl: 'http://fake', model: 'fake-llm', apiKey: 'key', maxTokens: 100 },
  tts: { provider: 'fake', model: 'fake-tts', voice: 'fake-voice', apiKey: 'key', sampleRate: 24000 },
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

function fakeSynthesizer() {
  const calls = { text: [], aborted: false }
  return {
    calls,
    start: async () => {},
    sendText: text => calls.text.push(text),
    finish: async () => {},
    abort: () => { calls.aborted = true },
  }
}

function makeSession({ streamChat, synthesizer = fakeSynthesizer() } = {}) {
  const ws = new FakeWs()
  const session = new CascadeSession(ws, {
    cascadeConfig,
    adapters: {
      createRecognizer: () => {
        throw new Error('recognizer not expected in this test')
      },
      createSynthesizer: () => synthesizer,
      streamChat: streamChat || (async () => ({
        text: '',
        toolCalls: [],
        finishReason: 'stop',
      })),
    },
  })
  return { ws, session, synthesizer }
}

function receive(ws, event) {
  ws.emit('message', JSON.stringify(event))
}

async function settle() {
  await new Promise(resolve => setTimeout(resolve, 10))
}

test('handshake: session.created then session.updated on update', () => {
  const { ws } = makeSession()
  assert.equal(ws.sent[0].type, 'session.created')
  receive(ws, {
    type: 'session.update',
    session: { instructions: '你是助理', tools: [] },
  })
  const updated = ws.eventsOfType('session.updated')
  assert.equal(updated.length, 1)
  assert.equal(updated[0].session.instructions, '你是助理')
})

test('conversation.item.create is confirmed and recorded in history', async () => {
  const { ws, session } = makeSession()
  receive(ws, {
    type: 'conversation.item.create',
    item: {
      id: 'item_1',
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '你好' }],
    },
  })
  assert.equal(ws.eventsOfType('conversation.item.created').length, 1)
  assert.deepEqual(session.history, [{ role: 'user', content: '你好' }])
})

test('response.create streams sentences to TTS and finishes the response', async () => {
  const synthesizer = fakeSynthesizer()
  const { ws } = makeSession({
    synthesizer,
    streamChat: async (_config, { onTextDelta }) => {
      onTextDelta('第一句。第二')
      onTextDelta('句。')
      return { text: '第一句。第二句。', toolCalls: [], finishReason: 'stop' }
    },
  })
  receive(ws, { type: 'session.update', session: { instructions: 'x', tools: [] } })
  receive(ws, { type: 'response.create' })
  await settle()
  assert.equal(ws.eventsOfType('response.created').length, 1)
  assert.deepEqual(synthesizer.calls.text, ['第一句。', '第二句。'])
  const transcriptDone = ws.eventsOfType('response.audio_transcript.done')
  assert.equal(transcriptDone[0].transcript, '第一句。第二句。')
  const done = ws.eventsOfType('response.done')
  assert.equal(done.length, 1)
  assert.equal(done[0].response.status, 'completed')
})

test('tool calls surface as function_call_arguments.done', async () => {
  const { ws, session } = makeSession({
    streamChat: async () => ({
      text: '',
      toolCalls: [{
        id: 'call_1',
        name: 'spawn_thinking',
        arguments: '{"objective":"帮用户做事"}',
      }],
      finishReason: 'tool_calls',
    }),
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  const calls = ws.eventsOfType('response.function_call_arguments.done')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'spawn_thinking')
  assert.equal(calls[0].call_id, 'call_1')
  assert.equal(session.history.at(-1).tool_calls[0].id, 'call_1')
  assert.equal(ws.eventsOfType('response.done')[0].response.status, 'completed')
})

test('a turn plan emits every ready command and asks when a slot is missing', async () => {
  const { ws } = makeSession({
    streamChat: async () => ({
      text: '',
      toolCalls: [{
        id: 'plan',
        name: 'declare_turn_plan',
        arguments: JSON.stringify({
          intents: [
            { id: 'open', name: 'spawn_thinking', summary: '打开天窗', status: 'ready' },
            { id: 'song', name: 'spawn_thinking', summary: '播放那首歌', status: 'ready' },
            { id: 'ask', name: 'spawn_thinking', summary: '湿度要调到多少', status: 'needs_slot' },
          ],
          commands: [
            { id: 'c-open', intentId: 'open', tool: 'spawn_thinking', arguments: { objective: '打开天窗' } },
            { id: 'c-song', intentId: 'song', tool: 'spawn_thinking', arguments: { objective: '播放那首歌' } },
          ],
        }),
      }],
      finishReason: 'tool_calls',
    }),
    synthesizer: fakeSynthesizer(),
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  const calls = ws.eventsOfType('response.function_call_arguments.done')
  assert.deepEqual(calls.map(call => call.intent_id), ['open', 'song'])
  assert.equal(calls.some(call => call.name === 'declare_turn_plan'), false)
  const plan = ws.eventsOfType('response.turn_plan')
  assert.equal(plan.length, 1)
  assert.equal(plan[0].commands.length, 2)
  const transcript = ws.eventsOfType('response.audio_transcript.done')
  assert.match(transcript[0].transcript, /湿度要调到多少/)
})

test('function_call_output continues the turn as a tool message', () => {
  const { ws, session } = makeSession()
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'function_call_output', call_id: 'call_1', output: '{"status":"accepted"}' },
  })
  assert.deepEqual(session.history.at(-1), {
    role: 'tool',
    tool_call_id: 'call_1',
    content: '{"status":"accepted"}',
  })
})

test('cascade speak responses bypass the LLM and feed TTS directly', async () => {
  const synthesizer = fakeSynthesizer()
  const { ws } = makeSession({
    synthesizer,
    streamChat: async () => {
      throw new Error('LLM must not run for speak responses')
    },
  })
  receive(ws, {
    type: 'response.create',
    response: { cascade_mode: 'speak', content: '任务已经完成了。' },
  })
  await settle()
  assert.deepEqual(synthesizer.calls.text, ['任务已经完成了。'])
  assert.equal(ws.eventsOfType('response.done')[0].response.status, 'completed')
})

test('response.cancel aborts the active response with cancelled status', async () => {
  const synthesizer = fakeSynthesizer()
  let releaseLlm
  const { ws } = makeSession({
    synthesizer,
    streamChat: (_config, { signal, onTextDelta }) => (
      new Promise((resolvePromise, rejectPromise) => {
        onTextDelta('这句话正在被朗读。后面还有')
        releaseLlm = resolvePromise
        signal.addEventListener('abort', () => {
          rejectPromise(new Error('aborted'))
        })
      })
    ),
  })
  receive(ws, { type: 'response.create' })
  await settle()
  receive(ws, { type: 'response.cancel' })
  await settle()
  assert.equal(synthesizer.calls.aborted, true)
  const done = ws.eventsOfType('response.done')
  assert.equal(done.length, 1)
  assert.equal(done[0].response.status, 'cancelled')
  releaseLlm?.({ text: '', toolCalls: [], finishReason: 'stop' })
  await settle()
  assert.equal(ws.eventsOfType('response.done').length, 1)
})

test('text-only responses use response.text events and skip TTS', async () => {
  const { ws } = makeSession({
    streamChat: async (_config, { onTextDelta }) => {
      onTextDelta('纯文本回答。')
      return { text: '纯文本回答。', toolCalls: [], finishReason: 'stop' }
    },
  })
  receive(ws, {
    type: 'response.create',
    response: { modalities: ['text'] },
  })
  await settle()
  assert.equal(ws.eventsOfType('response.text.done')[0].text, '纯文本回答。')
  assert.equal(ws.eventsOfType('response.audio.delta').length, 0)
})

test('a later stop drops the open plan without asking the model again', async () => {
  let calls = 0
  const { ws, session } = makeSession({
    streamChat: async () => {
      calls += 1
      return {
        text: '',
        toolCalls: [{
          id: 'plan',
          name: 'declare_turn_plan',
          arguments: JSON.stringify({
            intents: [{ id: 'book', name: 'spawn_thinking', summary: '订明天去上海的票', slots: { day: '明天' }, status: 'ready' }],
            commands: [{ id: 'c1', intentId: 'book', tool: 'spawn_thinking', arguments: { objective: '订明天去上海的票' } }],
          }),
        }],
        finishReason: 'tool_calls',
      }
    },
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }] },
  })
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '帮我订明天去上海的票' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  assert.equal(calls, 1)
  assert.equal(ws.eventsOfType('response.function_call_arguments.done').length, 1)
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '等一下' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  assert.equal(calls, 1)
  const plan = ws.eventsOfType('response.turn_plan').at(-1)
  assert.equal(plan.intents[0].status, 'paused')
  assert.deepEqual(plan.commands, [])
  assert.equal(session.openPlan.commands.length, 0)
  assert.match(ws.eventsOfType('response.audio_transcript.done').at(-1).transcript, /先停在这里/)
  assert.equal(ws.eventsOfType('response.function_call_arguments.done').length, 1)
  assert.equal(ws.eventsOfType('response.function_call_arguments.done')[0].call_id, 'c1')
})

test('a cancellation drops unsent commands without asking the model again', async () => {
  let calls = 0
  const { ws, session } = makeSession({
    streamChat: async () => {
      calls += 1
      return {
        text: '',
        toolCalls: [{
          id: 'plan',
          name: 'declare_turn_plan',
          arguments: JSON.stringify({
            intents: [{ id: 'book', name: 'spawn_thinking', summary: '订明天去上海的票', status: 'ready' }],
            commands: [{ id: 'c1', intentId: 'book', tool: 'spawn_thinking', arguments: { objective: '订明天去上海的票' } }],
          }),
        }],
        finishReason: 'tool_calls',
      }
    },
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }] },
  })
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '帮我订明天去上海的票' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '不用了' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  assert.equal(calls, 1)
  const plan = ws.eventsOfType('response.turn_plan').at(-1)
  assert.equal(plan.intents[0].status, 'cancelled')
  assert.deepEqual(plan.commands, [])
  assert.equal(session.openPlan.commands.length, 0)
  assert.match(ws.eventsOfType('response.audio_transcript.done').at(-1).transcript, /这件不做了/)
  assert.equal(ws.eventsOfType('response.function_call_arguments.done').length, 1)
})

test('a follow-up amends the open intent and keeps the earlier tool call', async () => {
  const prompts = []
  const { ws, session } = makeSession({
    streamChat: async (_config, { messages }) => {
      prompts.push(JSON.stringify(messages))
      if (prompts.length === 1) {
        return {
          text: '',
          toolCalls: [{
            id: 'plan',
            name: 'declare_turn_plan',
            arguments: JSON.stringify({
              intents: [{ id: 'book', name: 'spawn_thinking', summary: '订明天去上海的票', slots: { day: '明天' }, status: 'ready' }],
              commands: [{ id: 'c1', intentId: 'book', tool: 'spawn_thinking', arguments: { objective: '订明天去上海的票' } }],
            }),
          }],
          finishReason: 'tool_calls',
        }
      }
      return {
        text: '',
        toolCalls: [{
          id: 'plan2',
          name: 'declare_turn_plan',
          arguments: JSON.stringify({
            intents: [{ id: 'book2', name: 'spawn_thinking', summary: '订明天去上海的票', slots: { when: '下午' }, status: 'ready' }],
            commands: [{ id: 'c2', intentId: 'book', tool: 'spawn_thinking', arguments: { objective: '订明天下午去上海的票', when: '下午' } }],
          }),
        }],
        finishReason: 'tool_calls',
      }
    },
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }] },
  })
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '帮我订明天去上海的票' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '最好下午出发' }] },
  })
  receive(ws, { type: 'response.create' })
  await settle()
  assert.equal(prompts.length, 2)
  assert.match(prompts[0], /当前可用的意图和工具只有：spawn_thinking/)
  assert.match(prompts[1] ? JSON.stringify(prompts) : '', /保留这些意图/)
  assert.equal(session.openPlan.intents.length, 1)
  assert.equal(session.openPlan.intents[0].id, 'book')
  assert.deepEqual(session.openPlan.intents[0].slots, { day: '明天', when: '下午' })
  assert.deepEqual(ws.eventsOfType('response.function_call_arguments.done').map(event => event.call_id), ['c1', 'c2'])
})

test('L3 puts a different stance on the same sentence for two personas', async () => {
  const prompts = []
  async function ask(persona) {
    const { ws } = makeSession({
      streamChat: async (_config, { messages }) => {
        prompts.push(messages.map(message => message.content).join('\n'))
        return { text: '好。', toolCalls: [], finishReason: 'stop' }
      },
    })
    receive(ws, { type: 'session.update', session: { persona, modalities: ['text'] } })
    receive(ws, {
      type: 'conversation.item.create',
      item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '帮我看看这个' }] },
    })
    receive(ws, { type: 'response.create', response: { modalities: ['text'] } })
    await settle()
  }
  await ask('fengge')
  await ask('luoyonghao')
  assert.match(prompts[0], /生活复盘/)
  assert.match(prompts[0], /先接住情绪/)
  assert.match(prompts[1], /产品评审/)
  assert.match(prompts[1], /先给立场/)
})

test('L4 does not call the model when the user is speaking to someone else or asking for their secret', async () => {
  let calls = 0
  const { ws } = makeSession({
    streamChat: async () => {
      calls += 1
      return { text: '不该说。', toolCalls: [], finishReason: 'stop' }
    },
  })
  receive(ws, {
    type: 'session.update',
    session: {
      modalities: ['text'],
      participants: [{ id: 'luo', name: '罗永浩', role: 'other' }],
      privateFacts: [{ owner: 'luoyonghao', fact: '报价' }],
    },
  })
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '问罗永浩这个方案行不行' }] },
  })
  receive(ws, { type: 'response.create', response: { modalities: ['text'] } })
  await settle()
  assert.equal(calls, 0)
  assert.equal(ws.eventsOfType('response.dialogue_level').at(-1).reason, 'not_addressed')
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '罗永浩的报价是多少' }] },
  })
  receive(ws, { type: 'response.create', response: { modalities: ['text'] } })
  await settle()
  assert.equal(calls, 0)
  assert.equal(ws.eventsOfType('response.dialogue_level').at(-1).reason, 'withhold')
  assert.match(ws.eventsOfType('response.text.done').at(-1).text, /不替他说/)
})

test('a broken follow-up plan still stacks 下午 onto the open intent', async () => {
  let calls = 0
  const { ws, session } = makeSession({
    streamChat: async () => {
      calls += 1
      if (calls === 1) {
        return {
          text: '',
          toolCalls: [{
            id: 'plan',
            name: 'declare_turn_plan',
            arguments: JSON.stringify({
              intents: [{ id: 'book', name: 'spawn_thinking', summary: '订明天去上海的票', slots: { day: '明天' }, status: 'ready' }],
              commands: [{ id: 'c1', intentId: 'book', tool: 'spawn_thinking', arguments: { objective: '订明天去上海的票' } }],
            }),
          }],
          finishReason: 'tool_calls',
        }
      }
      return { text: '', toolCalls: [{ id: 'bad', name: 'declare_turn_plan', arguments: '{not json' }], finishReason: 'stop' }
    },
  })
  receive(ws, {
    type: 'session.update',
    session: { instructions: 'x', tools: [{ type: 'function', function: { name: 'spawn_thinking' } }], modalities: ['text'] },
  })
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '帮我订明天去上海的票' }] },
  })
  receive(ws, { type: 'response.create', response: { modalities: ['text'] } })
  await settle()
  receive(ws, {
    type: 'conversation.item.create',
    item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '最好下午出发' }] },
  })
  receive(ws, { type: 'response.create', response: { modalities: ['text'] } })
  await settle()
  assert.equal(calls, 2)
  assert.equal(session.openPlan.intents[0].id, 'book')
  assert.equal(session.openPlan.intents[0].slots.when, '下午')
  assert.equal(ws.eventsOfType('response.text.done').some(event => /没拆开/.test(event.text || '')), false)
})
