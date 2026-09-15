import assert from 'node:assert/strict'
import test from 'node:test'
import { MarkdownContextStore } from '../../server/src/memory/providers/markdown/context-store.mjs'
import {
  MEMORY_BACKUP_KIND,
  memoryAppendChange,
  memoryBackupFromDocuments,
  memoryContentLooksLikeSecrets,
  memoryDeletionChange,
  memoryEditChange,
  memoryImportChanges,
  memoryItemsFromDocuments,
  parseMemoryBackup,
  rewriteVisibleLine,
} from '../src/memory-control.js'

test('projects editable Markdown memory without exposing templates or comments', () => {
  const items = memoryItemsFromDocuments([{
    scope: 'user',
    revision: 'r1',
    editable: true,
    content: [
      '# USER',
      '<!-- template hint -->',
      '## 交互偏好',
      '- 默认使用简短中文回答',
    ].join('\n'),
  }, {
    scope: 'memory',
    revision: 'r2',
    editable: true,
    content: '# MEMORY\n\n## 项目\n\n- 正在做语音助手',
  }])
  assert.deepEqual(items.map(item => ({
    scope: item.scope,
    section: item.section,
    text: item.text,
  })), [{
    scope: 'user',
    section: '交互偏好',
    text: '默认使用简短中文回答',
  }, {
    scope: 'memory',
    section: '项目',
    text: '正在做语音助手',
  }])
})

function deletionFixture(content, { scope = 'memory' } = {}) {
  let source = String(content).replaceAll('\0', '').replace(/\r\n?/gu, '\n').trim()
  const store = new MarkdownContextStore({
    filePath: `/virtual/${scope}.md`,
    scope,
    maxChars: 8000,
    onWarning() {},
  })
  store.readRaw = () => source
  store.persist = () => assert.fail('tests must not write files')
  const document = store.list('fixture-owner')[0]
  return {
    store,
    document,
    prepare(item, documents = [document], builder = memoryDeletionChange) {
      const change = builder(documents, item)
      return { change, result: store.prepareEdit('fixture-owner', change) }
    },
  }
}

test('deleting a short fact never damages a longer fact with the same prefix', () => {
  const fixture = deletionFixture('# MEMORY\n- 喜欢茶\n- 喜欢茶和咖啡\n- 喜欢散步')
  const item = memoryItemsFromDocuments([fixture.document]).find(entry => entry.text === '喜欢茶')
  const { result } = fixture.prepare(item)
  assert.deepEqual(
    memoryItemsFromDocuments([result.document]).map(entry => entry.text),
    ['喜欢茶和咖啡', '喜欢散步'],
  )
})

test('edits only the selected visible fact', () => {
  const fixture = deletionFixture('# MEMORY\n- 喜欢茶\n- 喜欢散步')
  const item = memoryItemsFromDocuments([fixture.document]).find(entry => entry.text === '喜欢茶')
  const { result } = fixture.prepare(item, [fixture.document], (documents, target) => (
    memoryEditChange(documents, target, '改成喜欢普洱')
  ))
  assert.deepEqual(
    memoryItemsFromDocuments([result.document]).map(entry => entry.text),
    ['改成喜欢普洱', '喜欢散步'],
  )
})

test('append change writes a bullet under the chosen document', () => {
  assert.deepEqual(
    memoryAppendChange([{ scope: 'user', revision: 'r1' }], { scope: 'memory', text: '住在杭州' }),
    { document: 'memory', append: '- 住在杭州' },
  )
  assert.equal(
    memoryAppendChange([{ scope: 'user', revision: 'r9' }], { scope: 'user', text: '- 已有列表符' }).expectedRevision,
    'r9',
  )
})

test('rewriteVisibleLine keeps list markers', () => {
  assert.equal(rewriteVisibleLine('- 喜欢茶', '喜欢茶', '喜欢咖啡'), '- 喜欢咖啡')
  assert.equal(rewriteVisibleLine('  * 喜欢茶', '喜欢茶', '喜欢咖啡'), '  * 喜欢咖啡')
})

test('memory backup exports documents without keys or extra fields', () => {
  const now = new Date('2026-09-15T12:00:00.000Z')
  const { backup, truncated } = memoryBackupFromDocuments([{
    scope: 'user',
    editable: true,
    revision: 'r1',
    content: '# USER\n- 默认使用简短中文回答',
  }, {
    scope: 'memory',
    editable: true,
    revision: 'r2',
    content: '# MEMORY\n- 正在做语音助手',
  }, {
    scope: 'assistant',
    editable: true,
    content: 'should stay out',
  }], now)
  assert.equal(truncated, false)
  assert.equal(backup.kind, MEMORY_BACKUP_KIND)
  assert.equal(backup.version, 1)
  assert.equal(backup.exportedAt, now.toISOString())
  assert.deepEqual(backup.documents.map(item => item.scope), ['user', 'memory'])
  assert.equal(Object.keys(backup).sort().join(), 'documents,exportedAt,kind,truncated,version')
  assert.throws(
    () => memoryBackupFromDocuments([{
      scope: 'user', editable: true, content: 'DASHSCOPE_API_KEY=sk-live-should-not-export',
    }]),
    /密钥/,
  )
})

test('memory backup import replaces documents and rejects secrets', () => {
  const current = [{
    scope: 'user',
    revision: 'r1',
    editable: true,
    content: '# USER\n- 旧偏好',
  }]
  const backup = parseMemoryBackup(JSON.stringify({
    kind: MEMORY_BACKUP_KIND,
    version: 1,
    documents: [{ scope: 'user', content: '# USER\n- 新偏好' }],
  }))
  assert.deepEqual(memoryImportChanges(current, backup), [{
    document: 'user',
    expectedRevision: 'r1',
    edits: [{ old_text: '# USER\n- 旧偏好', new_text: '# USER\n- 新偏好' }],
  }])
  assert.equal(memoryContentLooksLikeSecrets('LIVEAVATAR_API_KEY=abc'), true)
  assert.throws(
    () => parseMemoryBackup(JSON.stringify({
      kind: MEMORY_BACKUP_KIND,
      version: 1,
      apiKey: 'secret',
      documents: [{ scope: 'user', content: '- 偏好' }],
    })),
    /无法识别的字段/,
  )
  assert.throws(
    () => parseMemoryBackup(JSON.stringify({
      kind: MEMORY_BACKUP_KIND,
      version: 1,
      documents: [{ scope: 'user', content: 'OPENAI_API_KEY=sk-ant-abcdefghijklmnopqrst' }],
    })),
    /密钥/,
  )
})
