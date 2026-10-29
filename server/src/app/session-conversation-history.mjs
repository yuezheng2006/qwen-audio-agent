import { replaySession } from '../session/session-replay.mjs'
import { projectFrontendConversation } from '../conversation/frontend-conversation-projection.mjs'

/**
 * Adapts the durable, domain-neutral Session Journal to the in-memory
 * conversation projection. Neither the Realtime runtime nor UI clients need
 * to understand the journal's JSONL representation.
 */
export class SessionConversationHistory {
  constructor({
    conversationSync,
    sessionJournal,
    logger = null,
    limit,
  } = {}) {
    if (!conversationSync) throw new TypeError('conversationSync is required')
    if (!sessionJournal) throw new TypeError('sessionJournal is required')
    this.conversationSync = conversationSync
    this.sessionJournal = sessionJournal
    this.logger = logger
    this.limit = limit
    this.started = false
    this.deleted = new Set()
  }

  start() {
    if (this.started) return 0
    this.started = true
    const restored = this.restoreAll()
    this.conversationSync.setRecordFilter?.(({ ownerId, sessionId }) => !this.isDeleted({ ownerId, sessionId }))
    this.conversationSync.setRecordObserver?.((message, context) => {
      this.append(message, context)
    })
    return restored
  }

  restoreAll() {
    const read = this.sessionJournal.iterateSync || this.sessionJournal.readAllSync
    if (typeof read !== 'function') return 0
    let restored = 0
    for (const entry of read.call(this.sessionJournal)) {
      try {
        const replay = replaySession(entry.records)
        const ownerId = String(replay.header.ownerId || '')
        const sessionId = String(replay.header.sessionId || '')
        if (!ownerId || !sessionId) continue
        if (entry.records.some(record => record.type === 'qwaudio/conversation/deleted')) {
          this.deleted.add(this.key(ownerId, sessionId))
          this.conversationSync.clear?.({ ownerId, sessionId })
          continue
        }
        const messages = projectFrontendConversation(replay.messages, {
          limit: this.limit,
        })
        // Projection may omit the newest internal result. Preserve the full
        // journal watermark without restoring its hidden conversation content.
        const historyPosition = replay.messages.reduce((latest, message) => (
          Number.isSafeInteger(message.historyPosition)
            ? Math.max(latest, message.historyPosition)
            : latest
        ), 0)
        this.conversationSync.restore?.({ ownerId, sessionId, messages, historyPosition })
        restored += messages.length
      } catch (error) {
        this.logger?.warn('conversation_history.restore_failed', {
          path: entry.path,
          error,
        })
      }
    }
    return restored
  }

  append(message, context = {}) {
    if (!context.ownerId || !message?.id || this.isDeleted(context)) return
    const pending = this.sessionJournal.append({
      ownerId: context.ownerId,
      sessionId: context.sessionId || 'main',
      event: {
        type: message.role === 'user' ? 'user/message' : 'assistant/message',
        turnId: message.turnId || null,
        taskId: message.taskId || null,
        source: message.source || 'conversation-sync',
        payload: {
          messageId: message.id,
          historyPosition: message.historyPosition,
          content: message.content,
          ...(message.generatedContent !== undefined ? { generatedContent: message.generatedContent } : {}),
          ...(message.playback ? { playback: { ...message.playback } } : {}),
          inputs: message.inputs || [],
          taskIds: message.taskIds || [],
          citations: message.citations || [],
        },
      },
    })
    pending?.catch?.(error => {
      this.logger?.warn('conversation_history.append_failed', {
        ownerId: context.ownerId,
        sessionId: context.sessionId || 'main',
        error,
      })
    })
  }

  key(ownerId, sessionId = 'main') {
    return JSON.stringify([String(ownerId || ''), String(sessionId || 'main')])
  }

  isDeleted({ ownerId, sessionId }) {
    return this.deleted.has(this.key(ownerId, sessionId))
  }

  async list({ ownerId }) {
    await this.sessionJournal.flush?.()
    const result = []
    for (const entry of this.sessionJournal.readAllSync?.() || []) {
      const replay = replaySession(entry.records)
      if (replay.header.ownerId !== ownerId) continue
      const sessionId = replay.header.sessionId
      if (this.isDeleted({ ownerId, sessionId }) || entry.records.some(event => event.type === 'qwaudio/conversation/deleted')) continue
      const messages = projectFrontendConversation(replay.messages, { limit: this.limit })
      if (!messages.length) continue
      const title = String(messages.find(message => message.role === 'user')?.content || messages[0].content || '未命名对话').replace(/\s+/g, ' ').trim().slice(0, 60)
      result.push({ id: sessionId, title, updatedAt: messages.at(-1).createdAt || Date.parse(replay.header.createdAt) || 0, messageCount: messages.length })
    }
    return result.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async remove({ ownerId, sessionId }) {
    if (this.isDeleted({ ownerId, sessionId })) return false
    const existing = (await this.list({ ownerId })).some(item => item.id === sessionId)
    if (!existing) return false
    const key = this.key(ownerId, sessionId)
    // Seal before awaiting the journal queue, so a late connection cannot
    // repopulate either the UI projection or its durable message history.
    this.deleted.add(key)
    try {
      const stored = typeof this.sessionJournal.redactConversation === 'function'
        ? await this.sessionJournal.redactConversation(ownerId, sessionId)
        : await this.sessionJournal.append({ ownerId, sessionId, event: { type: 'qwaudio/conversation/deleted', payload: { scope: 'conversation_history' } } })
      if (!stored) throw new Error('Unable to persist conversation deletion')
      this.conversationSync.clear?.({ ownerId, sessionId })
      return true
    } catch (error) {
      this.deleted.delete(key)
      throw error
    }
  }

  async messages({ ownerId, sessionId }) {
    if (this.isDeleted({ ownerId, sessionId })) return []
    if (typeof this.sessionJournal.read !== 'function') {
      return this.conversationSync.frontendContext({ ownerId, sessionId })
    }
    const records = await this.sessionJournal.read(ownerId, sessionId)
    return projectFrontendConversation(
      replaySession(records, { sessionId }).messages,
      { limit: this.limit },
    )
  }

  close() {
    this.conversationSync.setRecordObserver?.(null)
    this.conversationSync.setRecordFilter?.(null)
    this.started = false
  }
}
