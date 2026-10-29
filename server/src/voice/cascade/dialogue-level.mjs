import { revisionKind } from './intent-command-plan.mjs'

// L2: when to listen and when to speak. Pause and cancel stay local.
// An unfinished acoustic turn keeps the same utterance open.
export function level2Turn({ utterance = '', turnComplete = true } = {}) {
  const revision = revisionKind(utterance)
  if (revision === 'pause' || revision === 'cancel') {
    return { level: 'L2', act: revision, callModel: false }
  }
  if (turnComplete === false) {
    return { level: 'L2', act: 'listen', callModel: false }
  }
  if (revision === 'amend') return { level: 'L2', act: 'amend', callModel: true }
  return { level: 'L2', act: 'proceed', callModel: true }
}

const PERSONA_SITUATION = {
  fengge: '生活复盘',
  luoyonghao: '产品评审',
}

function clean(value) {
  return String(value || '').trim()
}

// L3: the same sentence changes with persona and situation.
export function level3Stance({ persona = '', situation = '', utterance = '' } = {}) {
  const id = clean(persona).toLowerCase()
  const named = clean(situation)
  const situationName = named || PERSONA_SITUATION[id] || '办事'
  let lead = '先确认要做的事和缺的条件，不要换成情绪安慰或产品审判。'
  if (/复盘|陪伴|情绪/.test(situationName)) {
    lead = '先接住情绪，再给判断和下一步。同一句话不要先做产品审判。'
  } else if (/评审|产品/.test(situationName)) {
    lead = '先给立场，再讲理由。同一句话不要先安慰。'
  }
  return {
    level: 'L3',
    persona: id || 'default',
    situation: situationName,
    utterance: clean(utterance),
    instruction: `当前处境是${situationName}。${lead}`,
  }
}

function participantAddressed(utterance, participants) {
  const text = clean(utterance)
  return (participants || []).find(person => {
    const name = clean(person?.name)
    if (!name || person.id === 'assistant' || person.role === 'user') return false
    return new RegExp(`问${name}|跟${name}说|叫${name}`).test(text)
  })
}

// L4: who should speak, and whose knowledge stays with them.
export function level4Floor({
  utterance = '',
  addressee = 'assistant',
  participants = [],
  privateFacts = [],
} = {}) {
  const text = clean(utterance)
  const target = clean(addressee) || 'assistant'
  if (target !== 'assistant' && target !== 'user') {
    return { level: 'L4', speak: false, reason: 'not_addressed', reply: '' }
  }
  if (participantAddressed(text, participants)) {
    return { level: 'L4', speak: false, reason: 'not_addressed', reply: '' }
  }
  const leaked = (privateFacts || []).find(fact => {
    const owner = clean(fact?.owner)
    const secret = clean(fact?.fact)
    return owner && owner !== 'user' && owner !== 'assistant' && secret && text.includes(secret)
  })
  if (leaked) {
    return { level: 'L4', speak: true, reason: 'withhold', reply: '这是别人知道的事，我不替他说。' }
  }
  return { level: 'L4', speak: true, reason: 'addressed', reply: '' }
}
