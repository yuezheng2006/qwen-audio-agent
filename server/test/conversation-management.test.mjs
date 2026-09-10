import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SessionJournalRegistry } from '../src/session/session-journal-registry.mjs'
import { ConversationSync } from '../src/conversation/conversation-sync.mjs'
import { SessionConversationHistory } from '../src/app/session-conversation-history.mjs'

test('conversation removal seals late writes and restart while retaining task events', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'conversation-removal-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const journal = new SessionJournalRegistry({ directory })
  const sync = new ConversationSync()
  const history = new SessionConversationHistory({ conversationSync: sync, sessionJournal: journal })
  history.start()
  sync.record({ ownerId: 'owner-a', sessionId: 'same', id: 'one', role: 'user', source: 'text-user', content: '需要删除的私密聊天' })
  sync.record({ ownerId: 'owner-b', sessionId: 'same', id: 'two', role: 'user', source: 'text-user', content: '另一用户的内容' })
  await journal.append({ ownerId: 'owner-a', sessionId: 'same', event: { type: 'qwaudio/task/event', taskId: 'task-one', payload: { task: { id: 'task-one', status: 'completed' } } } })
  assert.equal((await history.list({ ownerId: 'owner-a' }))[0].title, '需要删除的私密聊天')
  assert.equal(await history.remove({ ownerId: 'owner-b', sessionId: 'missing' }), false)
  assert.equal(await history.remove({ ownerId: 'owner-a', sessionId: 'same' }), true)
  assert.equal(sync.record({ ownerId: 'owner-a', sessionId: 'same', id: 'late', role: 'assistant', source: 'realtime-direct', content: '迟到的旧连接' }), null)
  assert.deepEqual(sync.frontendContext({ ownerId: 'owner-a', sessionId: 'same' }), [])
  assert.deepEqual(await history.list({ ownerId: 'owner-a' }), [])
  const raw = readFileSync(journal.get('owner-a', 'same').filePath, 'utf8')
  assert.doesNotMatch(raw, /需要删除的私密聊天|迟到的旧连接/)
  assert.match(raw, /qwaudio\/conversation\/deleted/)
  assert.equal(journal.taskSnapshotsSync()[0].id, 'task-one')
  history.close()
  const restored = new SessionConversationHistory({ conversationSync: new ConversationSync(), sessionJournal: new SessionJournalRegistry({ directory }) })
  restored.start()
  assert.equal(restored.isDeleted({ ownerId: 'owner-a', sessionId: 'same' }), true)
  assert.deepEqual(await restored.messages({ ownerId: 'owner-a', sessionId: 'same' }), [])
  assert.equal((await restored.messages({ ownerId: 'owner-b', sessionId: 'same' }))[0].content, '另一用户的内容')
  assert.equal(restored.conversationSync.record({ ownerId: 'owner-a', sessionId: 'same', id: 'late-restart', role: 'user', source: 'text-user', content: '不允许复活' }), null)
  restored.close()
})

test('conversation redaction serializes queued writes and preserves replay sequence and event deduplication', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'conversation-queue-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const registry = new SessionJournalRegistry({ directory })
  const journal = registry.get('owner', 'queue')
  const before = journal.append({ type: 'user/message', eventId: 'chat', source: 'text-user', payload: { content: 'queued private text' } })
  const task = { type: 'qwaudio/task/event', eventId: 'task-event', payload: { task: { id: 'survivor', status: 'completed' } } }
  const retained = journal.append(task)
  const deletion = registry.redactConversation('owner', 'queue')
  const after = journal.append({ type: 'qwaudio/task/event', eventId: 'later-task', payload: { task: { id: 'later', status: 'completed' } } })
  await Promise.all([before, retained, deletion, after])
  assert.deepEqual(journal.events.map(event => event.seq), [1, 2, 3])
  assert.equal((await journal.append(task)).seq, 1)
  assert.equal(journal.events.length, 3)
  assert.doesNotMatch(readFileSync(journal.filePath, 'utf8'), /queued private text/)
  const reopened = new SessionJournalRegistry({ directory })
  assert.deepEqual((await reopened.read('owner', 'queue')).slice(1).map(event => event.seq), [1, 2, 3])
  assert.deepEqual(reopened.taskSnapshotsSync().map(task => task.id).sort(), ['later', 'survivor'])
})
