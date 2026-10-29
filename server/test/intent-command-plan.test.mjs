import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TURN_PLAN_TOOL_NAME,
  catalogFromTools,
  formatTurnPlanInstruction,
  keepAmendment,
  mergeAmendment,
  normalizeTurnPlan,
  resolveExecutableCalls,
  revisionKind,
  stopOpenPlan,
  withTurnPlanTool,
} from '../src/voice/cascade/intent-command-plan.mjs'

const cabin = {
  intents: [
    { id: 'open', name: 'device.open', summary: '打开天窗', slots: { target: '天窗' }, status: 'ready' },
    { id: 'humidity', name: 'device.set', summary: '开启空气湿度', slots: { target: '空气湿度' }, status: 'ready' },
    { id: 'song', name: 'media.play', summary: '播放那首歌', slots: { query: '那首歌' }, status: 'ready' },
    { id: 'chat', name: 'chat.reply', summary: '顺便聊一句', status: 'chat' },
    { id: 'ask', name: 'device.set', summary: '湿度要调到多少', status: 'needs_slot' },
  ],
  commands: [
    { id: 'c-open', intentId: 'open', tool: 'spawn_thinking', arguments: { objective: '打开天窗' } },
    { id: 'c-humidity', intentId: 'humidity', tool: 'spawn_thinking', arguments: { objective: '开启空气湿度' }, dependsOn: ['c-open'] },
    { id: 'c-song', intentId: 'song', tool: 'spawn_thinking', arguments: { objective: '播放那首歌' } },
    { id: 'c-chat', intentId: 'chat', tool: 'spawn_thinking', arguments: { objective: '不该执行' } },
    { id: 'c-ask', intentId: 'ask', tool: 'spawn_thinking', arguments: { objective: '不该猜' } },
  ],
}

test('ready intents keep every command and leave chat or missing slots unexecuted', () => {
  const plan = normalizeTurnPlan(cabin)
  assert.deepEqual(plan.commands.map(command => command.id), ['c-open', 'c-song', 'c-humidity'])
  assert.deepEqual(plan.clarify.map(item => item.intentId), ['ask'])
  assert.equal(plan.intents.find(intent => intent.id === 'chat').status, 'chat')
})

test('a turn plan expands to one call per command and drops the plan tool itself', () => {
  const resolved = resolveExecutableCalls([{
    id: 'plan',
    name: TURN_PLAN_TOOL_NAME,
    arguments: JSON.stringify(cabin),
  }])
  assert.deepEqual(resolved.calls.map(call => call.name), [
    'spawn_thinking',
    'spawn_thinking',
    'spawn_thinking',
  ])
  assert.deepEqual(resolved.calls.map(call => JSON.parse(call.arguments).objective), [
    '打开天窗',
    '播放那首歌',
    '开启空气湿度',
  ])
  assert.equal(resolved.calls.some(call => call.name === TURN_PLAN_TOOL_NAME), false)
  assert.equal(resolved.clarify[0].ask, '湿度要调到多少')
})

test('native tool calls stay commands when the model does not submit a plan', () => {
  const resolved = resolveExecutableCalls([
    { id: 'a', name: 'memory', arguments: '{"action":"add"}' },
    { id: 'b', name: 'web_search', arguments: '{"q":"歌"}' },
  ])
  assert.equal(resolved.calls.length, 2)
  assert.deepEqual(resolved.calls.map(call => call.callId), ['a', 'b'])
  assert.equal(resolved.intents[0].status, 'ready')
  assert.equal(resolved.intents[0].name, 'memory')
})

test('a broken plan asks again instead of executing a guessed command', () => {
  const resolved = resolveExecutableCalls([{
    id: 'plan',
    name: TURN_PLAN_TOOL_NAME,
    arguments: '{not json',
  }])
  assert.deepEqual(resolved.calls, [])
  assert.match(resolved.clarify[0].ask, /再分一句说/)
})

test('undeclared intents are not executed', () => {
  const catalog = catalogFromTools([
    { type: 'function', function: { name: 'spawn_thinking' } },
  ], [
    { intent: 'weather.lookup', tool: 'weather', label: '查询天气' },
  ])
  const resolved = resolveExecutableCalls([{
    id: 'plan',
    name: TURN_PLAN_TOOL_NAME,
    arguments: JSON.stringify(cabin),
  }], catalog)
  assert.deepEqual(resolved.calls, [])
  assert.match(resolved.clarify.map(item => item.ask).join(''), /没有这项能力/)
})

test('a declared intent can call its enabled tool', () => {
  const catalog = catalogFromTools([
    { type: 'function', function: { name: 'weather' } },
  ], [
    { intent: 'weather.lookup', tool: 'weather', label: '查询天气' },
  ])
  const resolved = resolveExecutableCalls([{
    id: 'plan',
    name: TURN_PLAN_TOOL_NAME,
    arguments: JSON.stringify({
      intents: [{ id: 'w', name: 'weather.lookup', summary: '查北京天气', status: 'ready' }],
      commands: [{ id: 'c', intentId: 'w', tool: 'weather', arguments: { location: '北京' } }],
    }),
  }], catalog)
  assert.equal(resolved.calls.length, 1)
  assert.equal(resolved.calls[0].name, 'weather')
})

test('a follow-up amends the open intent and a stop drops its commands', () => {
  assert.equal(revisionKind('等一下'), 'pause')
  assert.equal(revisionKind('不用了'), 'cancel')
  assert.equal(revisionKind('最好下午出发'), 'amend')
  const open = {
    intents: [{ id: 'book', name: 'weather', summary: '订明天去上海的票', slots: { day: '明天' }, status: 'ready' }],
    commands: [{ callId: 'c1', intentId: 'book', name: 'weather', arguments: '{}' }],
  }
  const amended = mergeAmendment(open, {
    intents: [{ id: 'book2', name: 'weather', summary: '订明天去上海的票', slots: { when: '下午' }, status: 'ready' }],
    calls: [{ callId: 'c2', intentId: 'book', name: 'weather', arguments: '{"when":"下午"}' }],
    clarify: [],
  })
  assert.equal(amended.intents.length, 1)
  assert.equal(amended.intents[0].id, 'book')
  assert.deepEqual(amended.intents[0].slots, { day: '明天', when: '下午' })
  assert.deepEqual(amended.calls.map(call => call.callId), ['c2'])
  const stopped = stopOpenPlan(open, 'pause')
  assert.equal(stopped.intents[0].status, 'paused')
  assert.deepEqual(stopped.calls, [])
})

test('a broken model plan still keeps the open intent and stacks 下午', () => {
  const open = {
    intents: [{ id: 'book', name: 'spawn_thinking', summary: '订明天去上海的票', slots: { day: '明天' }, status: 'ready' }],
    commands: [{ callId: 'c1', intentId: 'book', name: 'spawn_thinking', arguments: '{}' }],
    calls: [{ callId: 'c1', intentId: 'book', name: 'spawn_thinking', arguments: '{}' }],
  }
  const broken = resolveExecutableCalls([{ id: 'plan', name: TURN_PLAN_TOOL_NAME, arguments: '{not json' }])
  const kept = keepAmendment(open, broken, '最好下午出发')
  assert.equal(kept.intents.length, 1)
  assert.equal(kept.intents[0].id, 'book')
  assert.equal(kept.intents[0].slots.day, '明天')
  assert.equal(kept.intents[0].slots.when, '下午')
  assert.equal(kept.clarify.some(item => /没拆开/.test(item.ask)), false)
})

test('the plan instruction names only the enabled tools and declared intents', () => {
  const catalog = catalogFromTools([
    { type: 'function', function: { name: 'spawn_thinking' } },
    { type: 'function', function: { name: 'weather' } },
  ], [
    { intent: 'weather.lookup', tool: 'weather' },
  ])
  const instruction = formatTurnPlanInstruction(catalog)
  assert.match(instruction, /当前可用的意图和工具只有：spawn_thinking、weather、weather.lookup。/)
  assert.equal(formatTurnPlanInstruction(null).includes('当前可用'), false)
})

test('the plan tool is added beside the existing tools', () => {
  const tools = withTurnPlanTool([{ type: 'function', function: { name: 'memory' } }])
  assert.deepEqual(tools.map(tool => tool.function.name), ['memory', TURN_PLAN_TOOL_NAME])
  assert.equal(withTurnPlanTool(tools).length, 2)
})
