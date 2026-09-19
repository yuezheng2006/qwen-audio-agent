const QUERY_NAME = /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/u

function clean(value) {
  return String(value || '').trim()
}

export function normalizeFrontendMcpSessionBinding(value, transportType) {
  if (value === undefined) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Frontend MCP sessionBinding must be an object.')
  }
  const extra = Object.keys(value).filter(key => key !== 'query')
  if (extra.length) {
    throw new Error('Frontend MCP sessionBinding only supports query.')
  }
  const query = clean(value.query)
  if (!QUERY_NAME.test(query)) {
    throw new Error('Frontend MCP sessionBinding.query is invalid.')
  }
  if (transportType !== 'streamable-http') {
    throw new Error('Frontend MCP sessionBinding requires Streamable HTTP.')
  }
  return { query }
}

export function bindFrontendMcpSessionUrl(url, sessionBinding, sessionId) {
  const query = clean(sessionBinding?.query)
  const id = clean(sessionId)
  if (!query || !id) return String(url || '')
  const bound = new URL(url)
  bound.searchParams.set(query, id)
  return bound.toString()
}

export function bindFrontendMcpServer(server, sessionId) {
  if (server?.transport?.type !== 'streamable-http') return server
  const url = bindFrontendMcpSessionUrl(
    server.transport.url,
    server.sessionBinding,
    sessionId,
  )
  if (url === server.transport.url) return server
  return {
    ...server,
    transport: {
      ...server.transport,
      url,
    },
  }
}
