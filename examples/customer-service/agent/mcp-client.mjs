import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import {
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

function sessionKey(sessionId, fallback = 'default') {
  return String(sessionId || '').trim() || fallback
}

// 后台 Agent 连的是 /mcp/backend —— 完整工具面。
// 前台连 /mcp/frontend 只拿到白名单子集，两者是同一份 executor 的两个入口。
export class ServiceMcpTools {
  constructor({
    origin = 'http://127.0.0.1:3110',
    sessionId = 'default',
  } = {}) {
    this.origin = origin
    this.defaultSessionId = sessionKey(sessionId)
    this.clients = new Map()
    this.connecting = new Map()
    this.definitions = null
  }

  forSession(sessionId) {
    const id = sessionKey(sessionId, this.defaultSessionId)
    return {
      list: options => this.list({ ...options, sessionId: id }),
      call: (name, args, options) => this.call(name, args, { ...options, sessionId: id }),
    }
  }

  sessionUrl(sessionId) {
    const url = new URL('/mcp/backend', this.origin)
    url.searchParams.set('sessionId', sessionKey(sessionId, this.defaultSessionId))
    return url
  }

  async start({ sessionId } = {}) {
    const id = sessionKey(sessionId, this.defaultSessionId)
    if (this.clients.has(id)) return this
    if (this.connecting.has(id)) return this.connecting.get(id)
    const pending = (async () => {
      const client = new Client({
        name: 'qwen-audio-agent-customer-service-agent',
        version: '1.0.0',
      })
      await client.connect(new StreamableHTTPClientTransport(this.sessionUrl(id)))
      this.clients.set(id, client)
      return this
    })().finally(() => {
      this.connecting.delete(id)
    })
    this.connecting.set(id, pending)
    return pending
  }

  async list({ sessionId } = {}) {
    await this.start({ sessionId })
    if (!this.definitions) {
      const client = this.clients.get(sessionKey(sessionId, this.defaultSessionId))
      const output = await client.listTools()
      this.definitions = Object.freeze((output.tools || []).map(tool => Object.freeze({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        // annotations 要带上来：executor 里 monetaryHint / destructiveHint
        // 决定这个动作要不要走 auth_required。丢了它，Agent 就分不出
        // 「查订单」和「退款」的区别。
        annotations: tool.annotations,
      })))
    }
    return this.definitions
  }

  async context({ signal } = {}) {
    const url = new URL('/api/service/context', this.origin)
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)].filter(Boolean)),
    })
    if (!response.ok) throw new Error(`Customer service context unavailable (${response.status})`)
    return response.json()
  }

  // Reset/new-customer replaces this ID. Do not carry a previous customer's
  // model history into the freshly initialized business session.
  async conversationId({ signal } = {}) {
    const context = await this.context({ signal })
    if (!context.conversationId) throw new Error('Customer service context is missing')
    return context.conversationId
  }

  async call(name, args = {}, { signal, sessionId } = {}) {
    await this.start({ sessionId })
    const client = this.clients.get(sessionKey(sessionId, this.defaultSessionId))
    const output = await client.callTool({
      name,
      arguments: args,
    }, undefined, { signal })
    const content = (output.content || [])
      .filter(part => part.type === 'text')
      .map(part => part.text)
      .join('\n')
      .trim()
    // 【工具的业务拒绝不是异常】「超出退货时限」「订单不是 pending」这些
    // 都通过 isError=false + 文本返回，Agent 要读懂并转告客户。
    // 只有真正的执行失败才 isError=true。
    if (output.isError) throw new Error(content || `Customer service tool ${name} failed`)
    return {
      content: content || '操作已完成',
      data: output.structuredContent || {},
    }
  }

  async close() {
    const clients = [...this.clients.values()]
    this.clients.clear()
    this.connecting.clear()
    this.definitions = null
    await Promise.all(clients.map(client => client.close()))
  }

  async revokeApproval(token) {
    const url = new URL('/api/service/approvals/revoke', this.origin)
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }), signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) throw new Error('Failed to revoke customer service approval')
  }
}
