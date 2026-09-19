import { WebSocketServer } from 'ws'
import { isAllowedOrigin } from '../../core/request-security.mjs'
import { verifyInboundToken } from '../../conversation/workspace.mjs'
import { config } from '../../core/config.mjs'
import { LiveTranslateSession } from './session.mjs'

const translateWss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 })

function rejectUpgrade(socket, status, message) {
  socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${message}`)
  socket.destroy()
}

export function handleLiveTranslateUpgrade({
  request,
  socket,
  head,
  url,
  identityManager,
  supportInboundToken,
  cascadeConfig = config.cascade,
  adapters = {},
  log = () => {},
  dashscope = {
    apiKey: config.dashscopeApiKey,
    baseUrl: config.audioRealtimeBaseUrl,
  },
} = {}) {
  if (url?.pathname !== '/api/translate') return false
  if (!isAllowedOrigin(request)) {
    rejectUpgrade(socket, '403 Forbidden', 'origin not allowed')
    return true
  }
  const identity = identityManager?.resolveUpgrade(request)
  if (identityManager && !identity) {
    rejectUpgrade(socket, '401 Unauthorized', 'identity required')
    return true
  }
  const checked = verifyInboundToken(url.searchParams.get('workspace'), url.searchParams.get('token'), {
    support: supportInboundToken,
  })
  if (!checked.ok) {
    rejectUpgrade(socket, '401 Unauthorized', 'workspace access denied')
    return true
  }
  translateWss.handleUpgrade(request, socket, head, ws => {
    new LiveTranslateSession(ws, { cascadeConfig, adapters, log, dashscope })
  })
  return true
}
