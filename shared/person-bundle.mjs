import { extractPersonaTraits, traitsFromSections } from './persona-traits.mjs'

export const PERSON_BUNDLE_KIND = 'lingora.person-bundle'
export const PERSON_BUNDLE_VERSION = 1

const BUNDLE_FIELDS = new Set([
  'kind', 'version', 'exportedAt', 'person', 'traits', 'voice', 'memory',
])
const PERSON_FIELDS = new Set(['id', 'displayName'])
const VOICE_FIELDS = new Set([
  'label', 'personaId', 'styleTags', 'memoryScopes', 'provider', 'remoteVoiceId',
])
const MEMORY_FIELDS = new Set(['documents'])
const SECRET_ASSIGNMENT = /^(?:export\s+)?[A-Z0-9_]*?(?:API[_-]?KEY|AUTH_SECRET|ACCESS_TOKEN|PRIVATE_KEY)\s*=/
const SECRET_TOKEN = /\b(?:sk-|sk-ant-|sk-live-)[A-Za-z0-9_-]{16,}\b/

function clean(value) {
  return String(value || '').trim()
}

function looksLikeSecrets(content) {
  const text = String(content || '')
  if (SECRET_TOKEN.test(text)) return true
  return text.split('\n').some(line => SECRET_ASSIGNMENT.test(line.trim()))
}

function assertNoSecrets(value, label) {
  if (looksLikeSecrets(typeof value === 'string' ? value : JSON.stringify(value || ''))) {
    throw new Error(`${label}含有密钥，已拒绝。`)
  }
}

export function personIdFromName(name) {
  const text = clean(name)
  const ascii = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  if (/^[a-z][a-z0-9_-]*$/.test(ascii)) return ascii
  let hash = 2166136261
  for (const char of text || 'person') {
    hash ^= char.codePointAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return `p-${(hash >>> 0).toString(16)}`
}

export function createPersonBundle({
  person,
  markdown,
  traits,
  voice,
  memory,
  now = new Date(),
} = {}) {
  const displayName = clean(person?.displayName || voice?.label)
  const id = clean(person?.id) || personIdFromName(displayName)
  if (!/^[a-z0-9_-]+$/.test(id)) throw new Error('invalid person id')
  const extracted = traitsFromSections(traits || extractPersonaTraits(markdown))
  const documents = Array.isArray(memory?.documents) ? memory.documents : []
  for (const document of documents) {
    assertNoSecrets(document?.content, '记忆')
  }
  assertNoSecrets(JSON.stringify(extracted), '人物特征')
  return {
    kind: PERSON_BUNDLE_KIND,
    version: PERSON_BUNDLE_VERSION,
    exportedAt: now.toISOString(),
    person: { id, displayName: displayName || id },
    traits: extracted,
    voice: {
      label: clean(voice?.label) || displayName,
      personaId: clean(voice?.personaId) || id,
      styleTags: [...new Set((voice?.styleTags || extracted.style.slice(0, 3)).map(clean).filter(Boolean))],
      memoryScopes: [...new Set((voice?.memoryScopes || ['user', 'memory', 'conversation']).map(clean).filter(Boolean))],
      ...(clean(voice?.provider) ? { provider: clean(voice.provider) } : {}),
      ...(clean(voice?.remoteVoiceId) ? { remoteVoiceId: clean(voice.remoteVoiceId) } : {}),
    },
    memory: { documents: documents.map(item => ({ scope: item.scope, content: String(item.content || '') })) },
  }
}

export function parsePersonBundle(raw) {
  let value
  try {
    value = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    throw new Error('人物包不是有效的 JSON。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('人物包格式无法识别。')
  }
  for (const key of Object.keys(value)) {
    if (!BUNDLE_FIELDS.has(key)) throw new Error('人物包包含无法识别的字段，已拒绝导入。')
  }
  if (value.kind !== PERSON_BUNDLE_KIND || value.version !== PERSON_BUNDLE_VERSION) {
    throw new Error('这不是聆界人物包。')
  }
  for (const key of Object.keys(value.person || {})) {
    if (!PERSON_FIELDS.has(key)) throw new Error('人物字段无法识别。')
  }
  for (const key of Object.keys(value.voice || {})) {
    if (!VOICE_FIELDS.has(key)) throw new Error('音色字段无法识别。')
  }
  for (const key of Object.keys(value.memory || {})) {
    if (!MEMORY_FIELDS.has(key)) throw new Error('记忆字段无法识别。')
  }
  return createPersonBundle({
    person: value.person,
    traits: value.traits,
    voice: value.voice,
    memory: value.memory,
    now: value.exportedAt ? new Date(value.exportedAt) : new Date(),
  })
}

export function voiceMarkdownFromTraits(bundle) {
  const person = bundle?.person || {}
  const traits = traitsFromSections(bundle?.traits)
  const lines = [
    `# ${person.displayName || person.id}｜语音运行切片`,
    '',
    '## 身份卡',
    ...(traits.identity.length ? traits.identity.map(item => `- ${item}`) : ['- 依据用户提供的公开资料塑造，不代表本人。']),
    '',
    '## 经历',
    ...(traits.biography.length ? traits.biography.map(item => `- ${item}`) : ['- 尚未填写经历。']),
    '',
    '## 表达DNA',
    ...(traits.style.length ? traits.style.map(item => `- ${item}`) : ['- 用第一人称说话，口吻稳定。']),
    '',
    '## 决策启发式',
    ...(traits.heuristics.length ? traits.heuristics.map(item => `- ${item}`) : ['- 不知道就说不知道。']),
  ]
  if (traits.extra.length) {
    lines.push('', '## 其他特征', ...traits.extra.map(item => `- ${item}`))
  }
  return `${lines.join('\n')}\n`
}
