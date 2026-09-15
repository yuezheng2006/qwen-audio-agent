import { apiUrl } from './app-paths.js'

export const MEMORY_SCOPE_LABELS = Object.freeze({
  user: '交互偏好',
  memory: '长期记忆',
})

export const MEMORY_BACKUP_KIND = 'lingora.memory-backup'
export const MEMORY_BACKUP_VERSION = 1

const TRUNCATED_SUFFIX = '\n\n<!-- 内容过长，已截断；精确编辑前请缩小文档 -->'
const BACKUP_FIELDS = new Set(['kind', 'version', 'exportedAt', 'truncated', 'documents'])
const SECRET_ASSIGNMENT = /^(?:export\s+)?[A-Z0-9_]*?(?:API[_-]?KEY|AUTH_SECRET|ACCESS_TOKEN|PRIVATE_KEY)\s*=/
const SECRET_TOKEN = /\b(?:sk-|sk-ant-|sk-live-)[A-Za-z0-9_-]{16,}\b/

function sourceContent(document) {
  return String(document?.content || '').replace(/\r\n?/gu, '\n')
}

function visibleLines(content) {
  let inComment = false
  return content.split('\n').map(raw => {
    let visible = ''
    let retained = ''
    let offset = 0
    while (offset < raw.length) {
      if (inComment) {
        const end = raw.indexOf('-->', offset)
        retained += raw.slice(offset, end < 0 ? raw.length : end + 3)
        offset = end < 0 ? raw.length : end + 3
        inComment = end < 0
      } else {
        const start = raw.indexOf('<!--', offset)
        visible += raw.slice(offset, start < 0 ? raw.length : start)
        offset = start < 0 ? raw.length : start
        inComment = start >= 0
      }
    }
    return { raw, visible: visible.trim(), retained }
  })
}

function targetLine(documents, item) {
  const document = documents.find(candidate => candidate.scope === item?.scope)
  if (!document?.editable || !item?.revision || document.revision !== item.revision
    || !MEMORY_SCOPE_LABELS[document.scope]) {
    throw Object.assign(new Error('记忆已更新，请刷新后再试。'), { stale: true })
  }
  const snapshot = sourceContent(document)
  const truncated = snapshot.endsWith(TRUNCATED_SUFFIX)
  const content = truncated ? snapshot.slice(0, -TRUNCATED_SUFFIX.length) : snapshot
  const lines = visibleLines(content)
  const index = item.lineIndex
  const target = lines[index]
  if (!Number.isInteger(index) || !target?.visible || target.raw !== item.oldText
    || /^#{1,6}\s/u.test(target.visible)) {
    throw Object.assign(new Error('记忆条目已变化，请刷新后再试。'), { stale: true })
  }
  if (truncated && index === lines.length - 1) {
    throw new Error('这条记忆未完整加载，请缩小文档后再编辑。')
  }
  return { document, content, lines, index, target }
}

function uniqueSpanChange(documents, item, nextRaw) {
  const { document, content, lines, index, target } = targetLine(documents, item)
  const chunks = lines.map((line, position) => line.raw + (position < lines.length - 1 ? '\n' : ''))
  const replacement = nextRaw == null
    ? (target.retained ? target.retained + (index < lines.length - 1 ? '\n' : '') : '')
    : nextRaw + (index < lines.length - 1 ? '\n' : '')
  let start = index
  let end = index + 1
  while (true) {
    const oldText = chunks.slice(start, end).join('')
    if (content.indexOf(oldText) === content.lastIndexOf(oldText)) {
      return {
        document: document.scope,
        expectedRevision: item.revision,
        edits: [{
          old_text: oldText,
          new_text: chunks.slice(start, index).join('') + replacement + chunks.slice(index + 1, end).join(''),
        }],
      }
    }
    if (start > 0) start -= 1
    else end += 1
  }
}

export function rewriteVisibleLine(raw, visible, nextVisible) {
  const text = String(nextVisible || '').trim()
  if (!text) return null
  const bullet = String(raw || '').match(/^(\s*[-*+]\s+)/)
  if (bullet) return `${bullet[1]}${text}`
  const source = String(raw || '')
  const needle = String(visible || '')
  const at = source.indexOf(needle)
  if (at < 0) return text
  return source.slice(0, at) + text + source.slice(at + needle.length)
}

export function memoryDeletionChange(documents, item) {
  return uniqueSpanChange(documents, item, null)
}

export function memoryEditChange(documents, item, nextVisible) {
  const { target } = targetLine(documents, item)
  const nextRaw = rewriteVisibleLine(target.raw, target.visible, nextVisible)
  if (!nextRaw) return memoryDeletionChange(documents, item)
  return uniqueSpanChange(documents, item, nextRaw)
}

export function memoryAppendChange(documents, { scope, text } = {}) {
  const content = String(text || '').trim()
  if (!content) throw new Error('请输入要记住的内容。')
  if (!MEMORY_SCOPE_LABELS[scope]) throw new Error('请选择记忆类型。')
  const document = Array.isArray(documents)
    ? documents.find(candidate => candidate.scope === scope)
    : null
  const line = /^[-*+]\s+/.test(content) ? content : `- ${content}`
  return {
    document: scope,
    ...(document?.revision ? { expectedRevision: document.revision } : {}),
    append: line,
  }
}

export function memoryItemsFromDocuments(documents = []) {
  const items = []
  for (const document of documents) {
    if (!document?.editable || !MEMORY_SCOPE_LABELS[document.scope]) continue
    let section = ''
    const lines = visibleLines(sourceContent(document))
    for (let index = 0; index < lines.length; index += 1) {
      const { raw, visible } = lines[index]
      if (!visible) continue
      const heading = visible.match(/^#{2,6}\s+(.+)$/u)
      if (heading) {
        section = heading[1].trim()
        continue
      }
      if (/^#\s+/u.test(visible)) continue
      const bullet = visible.match(/^[-*+]\s+(.+)$/u)
      const text = (bullet?.[1] || visible).trim()
      if (!text) continue
      items.push({
        id: `${document.scope}:${document.revision}:${index}`,
        scope: document.scope,
        scopeLabel: MEMORY_SCOPE_LABELS[document.scope],
        section,
        text,
        oldText: raw,
        lineIndex: index,
        revision: document.revision,
      })
    }
  }
  return items
}

async function payload(response) {
  return response.json().catch(() => ({}))
}

export async function loadMemoryDocuments(signal) {
  const response = await fetch(apiUrl('/api/memory?scope=all&limit=64'), { signal })
  const body = await payload(response)
  if (!response.ok) {
    throw new Error(body.error || '暂时无法读取记忆，请检查服务后重试。')
  }
  if (!Array.isArray(body.documents)) throw new Error('记忆响应格式异常。')
  return body.documents
}

export async function applyMemoryChanges(changes) {
  const response = await fetch(apiUrl('/api/memory'), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  })
  const body = await payload(response)
  if (!response.ok) {
    throw Object.assign(
      new Error(body.error || (response.status === 409 ? '记忆已更新，请刷新后再试。' : '无法保存记忆。')),
      { stale: response.status === 409 },
    )
  }
  return Array.isArray(body.documents) ? body.documents : []
}

export function memoryContentLooksLikeSecrets(content) {
  const text = String(content || '')
  if (SECRET_TOKEN.test(text)) return true
  return text.split('\n').some(line => SECRET_ASSIGNMENT.test(line.trim()))
}

export function memoryBackupFilename(now = new Date()) {
  return `lingora-memory-${now.toISOString().slice(0, 10)}.json`
}

export function serializeMemoryBackup(backup) {
  return `${JSON.stringify(backup, null, 2)}\n`
}

export function memoryBackupFromDocuments(documents = [], now = new Date()) {
  const items = []
  let truncated = false
  for (const document of documents) {
    if (!MEMORY_SCOPE_LABELS[document?.scope] || document.editable !== true) continue
    let content = sourceContent(document)
    if (content.endsWith(TRUNCATED_SUFFIX)) {
      truncated = true
      content = content.slice(0, -TRUNCATED_SUFFIX.length)
    }
    if (memoryContentLooksLikeSecrets(content)) {
      throw new Error('记忆正文含有密钥，已取消导出。')
    }
    items.push({ scope: document.scope, content })
  }
  return {
    backup: {
      kind: MEMORY_BACKUP_KIND,
      version: MEMORY_BACKUP_VERSION,
      exportedAt: now.toISOString(),
      truncated,
      documents: items,
    },
    truncated,
  }
}

export function parseMemoryBackup(raw) {
  let value
  try {
    value = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    throw new Error('备份文件不是有效的 JSON。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('备份格式无法识别。')
  }
  for (const key of Object.keys(value)) {
    if (!BACKUP_FIELDS.has(key)) {
      throw new Error('备份包含无法识别的字段，已拒绝导入。')
    }
  }
  if (value.kind !== MEMORY_BACKUP_KIND || value.version !== MEMORY_BACKUP_VERSION) {
    throw new Error('这不是聆界记忆备份。')
  }
  if (!Array.isArray(value.documents) || value.documents.length === 0) {
    throw new Error('备份里没有记忆文档。')
  }
  const documents = []
  for (const item of value.documents) {
    if (!MEMORY_SCOPE_LABELS[item?.scope]) {
      throw new Error('备份包含无法识别的记忆类型。')
    }
    const content = String(item.content || '').replace(/\r\n?/gu, '\n')
    if (memoryContentLooksLikeSecrets(content)) {
      throw new Error('备份正文含有密钥，已拒绝导入。')
    }
    documents.push({ scope: item.scope, content })
  }
  return {
    kind: value.kind,
    version: value.version,
    truncated: value.truncated === true,
    documents,
  }
}

export function memoryReplaceDocumentChange(documents, { scope, content } = {}) {
  if (!MEMORY_SCOPE_LABELS[scope]) throw new Error('备份包含无法识别的记忆类型。')
  const next = String(content || '').replace(/\r\n?/gu, '\n').trimEnd()
  if (!next) return null
  const document = Array.isArray(documents)
    ? documents.find(candidate => candidate.scope === scope)
    : null
  if (!document?.revision) {
    return { document: scope, append: next }
  }
  const current = sourceContent(document)
  if (current.endsWith(TRUNCATED_SUFFIX)) {
    throw new Error('当前记忆未完整加载，请缩小文档后再导入。')
  }
  if (current === next || current.trimEnd() === next) return null
  return {
    document: scope,
    expectedRevision: document.revision,
    edits: [{ old_text: current, new_text: next }],
  }
}

export function memoryImportChanges(documents, backup) {
  const parsed = backup?.documents ? backup : parseMemoryBackup(backup)
  const changes = []
  for (const item of parsed.documents) {
    const change = memoryReplaceDocumentChange(documents, item)
    if (change) changes.push(change)
  }
  return changes
}
