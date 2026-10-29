// One spoken turn splits into two layers, the way iFlytek AIUI and Xiaoai do:
// an intent is what we understood (skill goal + slots). A command is the
// executable step bound to a tool. Chat and incomplete slots stay intents
// and never become a guessed command. Every ready command is kept.

export const TURN_PLAN_TOOL_NAME = 'declare_turn_plan'

export const TURN_PLAN_INSTRUCTION = [
  '用户一句话里可能有好几件事。',
  '有多件事、或事情要交给工具时，调用 declare_turn_plan。',
  '意图只写听懂了什么：名称、槽位、状态。',
  '指令才绑定要执行的工具，并且必须指向一个 status 为 ready 的意图。',
  '闲聊用 status=chat，不要带指令。',
  '缺了才能执行的参数时用 status=needs_slot，不要猜指令，用口语追问。',
  '每一件事都要留在清单里，不能只留最先听到的一件。',
  '意图名称只能用已启用能力声明的名字，或与工具同名。闲聊用 chat.reply。',
  '没有声明的意图不要编成指令。',
  '用户是在补充或改条件时，保留原来的意图，只更新槽位，不要另起一件事把前一件丢掉。',
  '用户说等一下、取消、不用了，不要再提交新指令。',
  '互不依赖的指令不要互相等待；后一步要用前一步结果时，在 dependsOn 里写前一条指令的 id。',
].join('')

export function turnPlanTool() {
  return {
    type: 'function',
    function: {
      name: TURN_PLAN_TOOL_NAME,
      description: '把这一轮听懂的意图和要执行的指令分开提交。意图不是工具调用。缺槽位或闲聊不要生成指令。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          intents: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                summary: { type: 'string' },
                slots: { type: 'object' },
                status: { type: 'string', enum: ['ready', 'needs_slot', 'chat'] },
              },
              required: ['name', 'status'],
            },
          },
          commands: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string' },
                intentId: { type: 'string' },
                tool: { type: 'string' },
                arguments: { type: 'object' },
                dependsOn: { type: 'array', items: { type: 'string' } },
              },
              required: ['intentId', 'tool'],
            },
          },
        },
        required: ['intents'],
      },
    },
  }
}

export function formatTurnPlanInstruction(catalog) {
  const names = []
  const seen = new Set()
  const add = name => {
    const value = text(name)
    if (!value || value === 'chat.reply' || seen.has(value)) return
    seen.add(value)
    names.push(value)
  }
  for (const name of catalog?.enabled || []) add(name)
  for (const name of catalog?.intentTools?.keys?.() || []) add(name)
  if (!names.length) return TURN_PLAN_INSTRUCTION
  return `${TURN_PLAN_INSTRUCTION}当前可用的意图和工具只有：${names.join('、')}。`
}

export function withTurnPlanTool(tools = []) {
  if (tools.some(tool => tool?.function?.name === TURN_PLAN_TOOL_NAME)) return tools
  return [...tools, turnPlanTool()]
}

function asObject(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function text(value) {
  return String(value || '').trim()
}

function normalizeIntent(raw, index) {
  const status = ['ready', 'needs_slot', 'chat'].includes(raw?.status) ? raw.status : 'chat'
  return {
    id: text(raw?.id) || `intent_${index + 1}`,
    name: text(raw?.name) || 'chat.reply',
    summary: text(raw?.summary),
    slots: raw?.slots && typeof raw.slots === 'object' && !Array.isArray(raw.slots) ? raw.slots : {},
    status,
  }
}

function orderCommands(commands) {
  const byId = new Map(commands.map(command => [command.id, command]))
  const incoming = new Map(commands.map(command => [command.id, 0]))
  const next = new Map(commands.map(command => [command.id, []]))
  for (const command of commands) {
    for (const dep of command.dependsOn) {
      if (!byId.has(dep) || dep === command.id) continue
      incoming.set(command.id, incoming.get(command.id) + 1)
      next.get(dep).push(command.id)
    }
  }
  const ready = commands.filter(command => incoming.get(command.id) === 0).map(command => command.id)
  const ordered = []
  const seen = new Set()
  while (ready.length) {
    const id = ready.shift()
    if (seen.has(id)) continue
    seen.add(id)
    ordered.push(byId.get(id))
    for (const child of next.get(id) || []) {
      incoming.set(child, incoming.get(child) - 1)
      if (incoming.get(child) === 0) ready.push(child)
    }
  }
  for (const command of commands) {
    if (!seen.has(command.id)) ordered.push(command)
  }
  return ordered
}

export function normalizeTurnPlan(raw) {
  const body = asObject(raw) || {}
  const intents = (Array.isArray(body.intents) ? body.intents : []).map(normalizeIntent)
  const intentById = new Map(intents.map(intent => [intent.id, intent]))
  const clarify = []
  const commands = []
  const seen = new Set()
  for (const [index, rawCommand] of (Array.isArray(body.commands) ? body.commands : []).entries()) {
    const intentId = text(rawCommand?.intentId)
    const tool = text(rawCommand?.tool)
    let intent = intentById.get(intentId)
    if (!intent && tool && tool !== TURN_PLAN_TOOL_NAME) {
      intent = normalizeIntent({ id: intentId || `intent_${intents.length + 1}`, name: tool, status: 'ready' }, intents.length)
      intents.push(intent)
      intentById.set(intent.id, intent)
    }
    if (!intent || intent.status !== 'ready' || !tool || tool === TURN_PLAN_TOOL_NAME) continue
    const id = text(rawCommand?.id) || `command_${index + 1}`
    if (seen.has(id)) continue
    seen.add(id)
    commands.push({
      id,
      intentId: intent.id,
      tool,
      arguments: rawCommand?.arguments && typeof rawCommand.arguments === 'object' && !Array.isArray(rawCommand.arguments)
        ? rawCommand.arguments
        : {},
      dependsOn: Array.isArray(rawCommand?.dependsOn) ? rawCommand.dependsOn.map(text).filter(Boolean) : [],
    })
  }
  for (const intent of intents) {
    if (intent.status !== 'needs_slot') continue
    clarify.push({
      intentId: intent.id,
      ask: intent.summary || `还需要补充「${intent.name}」缺少的信息。`,
    })
  }
  return { intents, commands: orderCommands(commands), clarify }
}

function commandFromToolCall(call, index) {
  const tool = text(call?.name)
  if (!tool || tool === TURN_PLAN_TOOL_NAME) return null
  const args = asObject(call?.arguments) || {}
  const intentId = `intent_tool_${index + 1}`
  return {
    intent: {
      id: intentId,
      name: tool,
      summary: '',
      slots: args,
      status: 'ready',
    },
    command: {
      id: text(call?.id) || `command_tool_${index + 1}`,
      intentId,
      tool,
      arguments: args,
      dependsOn: [],
      callId: text(call?.id),
      argumentText: typeof call?.arguments === 'string' ? call.arguments : JSON.stringify(args),
    },
  }
}

export function catalogFromTools(tools = [], declarations = []) {
  const enabled = new Set()
  for (const tool of tools) {
    const name = text(tool?.function?.name)
    if (name && name !== TURN_PLAN_TOOL_NAME) enabled.add(name)
  }
  const intentTools = new Map([['chat.reply', new Set()]])
  for (const name of enabled) intentTools.set(name, new Set([name]))
  for (const declaration of declarations) {
    const intent = text(declaration?.intent)
    const tool = text(declaration?.tool)
    if (!intent || !tool || !enabled.has(tool)) continue
    const allowed = intentTools.get(intent) || new Set()
    allowed.add(tool)
    intentTools.set(intent, allowed)
  }
  return { enabled, intentTools }
}

function callsFrom(commands) {
  return commands.map(command => ({
    callId: command.callId || command.id,
    name: command.tool,
    arguments: command.argumentText || JSON.stringify(command.arguments || {}),
    intentId: command.intentId,
  }))
}

function constrainToCatalog(intents, commands, clarify, catalog) {
  const intentById = new Map(intents.map(intent => [intent.id, intent]))
  const kept = []
  for (const command of commands) {
    const intent = intentById.get(command.intentId)
    const allowed = catalog.intentTools.get(intent?.name)
    if (intent && allowed?.has(command.tool) && catalog.enabled.has(command.tool)) {
      kept.push(command)
      continue
    }
    const summary = intent?.summary || intent?.name || command.tool
    if (intent) intent.status = 'unavailable'
    clarify.push({
      intentId: command.intentId,
      ask: `没有这项能力：${summary}`,
    })
  }
  for (const intent of intents) {
    if (intent.status !== 'chat' && intent.status !== 'needs_slot') continue
    if (intent.name === 'chat.reply' || catalog.intentTools.has(intent.name)) continue
    intent.status = 'unavailable'
    for (let index = clarify.length - 1; index >= 0; index -= 1) {
      if (clarify[index].intentId === intent.id) clarify.splice(index, 1)
    }
    clarify.push({
      intentId: intent.id,
      ask: `没有这项能力：${intent.summary || intent.name}`,
    })
  }
  return { intents, commands: kept, clarify, calls: callsFrom(kept) }
}

export function resolveExecutableCalls(toolCalls = [], catalog = null) {
  const intents = []
  const commands = []
  const clarify = []
  let planBroken = false
  for (const [index, call] of toolCalls.entries()) {
    if (text(call?.name) !== TURN_PLAN_TOOL_NAME) {
      const direct = commandFromToolCall(call, index)
      if (!direct) continue
      intents.push(direct.intent)
      commands.push(direct.command)
      continue
    }
    const plan = normalizeTurnPlan(call?.arguments)
    if (!asObject(call?.arguments)) planBroken = true
    intents.push(...plan.intents)
    commands.push(...plan.commands.map(command => ({
      ...command,
      callId: command.id,
      argumentText: JSON.stringify(command.arguments),
    })))
    clarify.push(...plan.clarify)
  }
  if (planBroken && !commands.length) {
    clarify.push({ intentId: '', ask: '这句话里有几件事，我没拆开，请再分一句说。' })
  }
  const ordered = orderCommands(commands)
  if (!catalog) {
    return { intents, clarify, calls: callsFrom(ordered) }
  }
  return constrainToCatalog(intents, ordered, clarify, catalog)
}

export function turnPlanView(resolved) {
  return {
    intents: (resolved?.intents || []).map(intent => ({
      id: intent.id,
      name: intent.name,
      summary: intent.summary || intent.name,
      status: intent.status,
    })),
    commands: (resolved?.calls || []).map(call => ({
      id: call.callId,
      intentId: call.intentId,
      tool: call.name,
    })),
  }
}

function compactUtterance(text) {
  return String(text || '').replace(/[\s，。！？、,.!?]/g, '')
}

export function revisionKind(text) {
  const compact = compactUtterance(text)
  if (!compact) return 'proceed'
  if (/^(等一下|稍等|等下|先别说|暂停|停下|停)$/.test(compact)) return 'pause'
  if (/^(取消|不用了|算了|别做了|不要了|停掉)$/.test(compact)) return 'cancel'
  if (/(改成|换成|最好|另外|还有|补充|下午|上午)/.test(compact)) return 'amend'
  return 'proceed'
}

export function stopOpenPlan(plan, kind) {
  const status = kind === 'pause' ? 'paused' : 'cancelled'
  return {
    intents: (plan?.intents || []).map(intent => ({ ...intent, status })),
    calls: [],
    clarify: [],
  }
}

export function localAmendmentSlots(utterance) {
  const compact = compactUtterance(utterance)
  const slots = {}
  if (compact.includes('下午')) slots.when = '下午'
  else if (compact.includes('上午')) slots.when = '上午'
  else if (compact.includes('中午')) slots.when = '中午'
  else if (compact.includes('晚上')) slots.when = '晚上'
  return slots
}

export function keepAmendment(openPlan, next, utterance) {
  const incoming = next?.intents?.length
    ? next
    : { ...(next || {}), intents: openPlan?.intents || [], calls: next?.calls || [] }
  const merged = mergeAmendment(openPlan, incoming)
  const extra = localAmendmentSlots(utterance)
  if (!Object.keys(extra).length) return merged
  return {
    ...merged,
    intents: (merged.intents || []).map((intent, index) => (
      index === 0 ? { ...intent, slots: { ...(intent.slots || {}), ...extra } } : intent
    )),
    clarify: (merged.clarify || []).filter(item => !/没拆开/.test(String(item.ask || ''))),
  }
}

export function mergeAmendment(openPlan, next) {
  if (!openPlan?.intents?.length) return next
  const intents = new Map(openPlan.intents.map(intent => [intent.name, { ...intent, slots: { ...(intent.slots || {}) } }]))
  for (const intent of next.intents || []) {
    const previous = intents.get(intent.name)
    intents.set(intent.name, previous ? {
      ...previous,
      ...intent,
      id: previous.id,
      slots: { ...previous.slots, ...(intent.slots || {}) },
      status: intent.status || previous.status,
    } : intent)
  }
  const replaced = new Set((next.calls || []).map(call => call.intentId))
  const namesById = new Map([...intents.values()].map(intent => [intent.id, intent.name]))
  const kept = (openPlan.commands || []).flatMap(command => {
    const name = namesById.get(command.intentId)
    const stillOpen = [...intents.values()].find(intent => intent.name === name)
    if (!stillOpen || stillOpen.status === 'cancelled' || stillOpen.status === 'paused') return []
    if (replaced.has(command.intentId) || replaced.has(stillOpen.id)) return []
    return [command]
  })
  return {
    ...next,
    intents: [...intents.values()],
    calls: [...kept, ...(next.calls || [])],
  }
}
