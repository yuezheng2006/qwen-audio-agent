import { MEMORY_PROVIDER_PROTOCOL_VERSION } from '../../provider.mjs'

const PATH_SAFE = /[^a-zA-Z0-9_.@+-]+/g

function cleanId(value, fallback) {
  const cleaned = String(value || '').replace(PATH_SAFE, '_').replace(/^\.+$/, '')
  return (cleaned || fallback).slice(0, 128)
}

function textsToRemember(changes = []) {
  const texts = []
  for (const change of changes) {
    const append = String(change?.append || '').trim()
    if (append) texts.push(append)
    for (const edit of change?.edits || []) {
      const next = String(edit?.new_text || '').trim()
      if (next) texts.push(next)
    }
  }
  return texts
}

export class EvermindMemoryProvider {
  constructor({
    documents,
    baseUrl = 'http://127.0.0.1:8088',
    userIdPrefix = 'qwa',
    appId = 'qwen-audio-agent',
    projectId = 'default',
    fetchImpl = globalThis.fetch,
    timeoutMs = 60_000,
  } = {}) {
    if (!documents) throw new Error('Evermind memory requires a document provider')
    this.documents = documents
    this.baseUrl = String(baseUrl || 'http://127.0.0.1:8088').replace(/\/+$/, '')
    this.userIdPrefix = cleanId(userIdPrefix, 'qwa')
    this.appId = cleanId(appId, 'qwen-audio-agent')
    this.projectId = cleanId(projectId, 'default')
    this.fetchImpl = fetchImpl
    this.timeoutMs = timeoutMs
    this.lastSyncError = null
  }

  describe() {
    return {
      protocolVersion: MEMORY_PROVIDER_PROTOCOL_VERSION,
      key: 'evermind',
      label: 'EverOS local memory',
      capabilities: {
        semanticQuery: true,
        sessionObservation: false,
        audioStreamObservation: false,
      },
    }
  }

  list(ownerId, options) {
    return this.documents.list(ownerId, options)
  }

  async apply(ownerId, changes, context) {
    const result = await this.documents.apply(ownerId, changes, context)
    const texts = textsToRemember(changes)
    if (result?.changed && texts.length) {
      try {
        await this.#remember(ownerId, texts.join('\n'))
        this.lastSyncError = null
      } catch (error) {
        this.lastSyncError = String(error?.message || error)
      }
    }
    return result
  }

  async query(ownerId, query) {
    const text = String(query || '').trim()
    if (!text) return { context: '', memories: [] }
    const data = await this.#request('/api/v1/memory/search', {
      user_id: this.#userId(ownerId),
      app_id: this.appId,
      project_id: this.projectId,
      query: text,
      method: 'keyword',
      top_k: 5,
    })
    const episodes = data?.data?.episodes || []
    const memories = episodes.map(episode => ({
      id: episode.id,
      content: String(episode.summary || episode.episode || '').trim(),
    })).filter(item => item.content)
    return {
      context: memories.map(item => item.content).join('\n'),
      memories,
    }
  }

  health() {
    return {
      ok: this.lastSyncError == null,
      configured: true,
      mode: 'oss',
      endpoint: this.baseUrl,
      warning: this.lastSyncError,
    }
  }

  async #remember(ownerId, content) {
    const sessionId = `qwa-${Date.now()}`
    await this.#request('/api/v1/memory/add', {
      session_id: sessionId,
      app_id: this.appId,
      project_id: this.projectId,
      messages: [{
        sender_id: this.#userId(ownerId),
        role: 'user',
        timestamp: Date.now(),
        content: `请记住：${content}`,
      }],
    })
    await this.#request('/api/v1/memory/flush', {
      session_id: sessionId,
      app_id: this.appId,
      project_id: this.projectId,
    })
  }

  #userId(ownerId) {
    return cleanId(`${this.userIdPrefix}_${ownerId || 'default'}`, 'qwa_default')
  }

  async #request(path, body) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload?.error?.message || payload?.detail || `EverOS ${response.status}`)
      }
      return payload
    } finally {
      clearTimeout(timer)
    }
  }
}
