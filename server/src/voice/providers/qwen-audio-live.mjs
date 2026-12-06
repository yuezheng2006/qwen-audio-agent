import { config } from '../../core/config.mjs'
import { providerRuntimeConfiguration } from './runtime-configuration.mjs'
import { realtimeModelCatalog, resolveRealtimeModelProfile } from '../../../../shared/realtime-model-catalog.mjs'
import { frontendTools, buildFrontendInstructions } from '../../frontend/frontend-tools.mjs'
import { RealtimeConfigurationError, isRecoverableRealtimeInactivityError } from '../realtime-errors.mjs'
import { createQwenAudioLiveProtocol } from './qwen-audio-live-protocol.mjs'

const connection = providerRuntimeConfiguration('qwen-audio-live')
const SESSION_MODEL = 'qwen-audio-4.0-realtime-preview'

function validateEndpoint() {
  let endpoint
  try { endpoint = new URL(connection.endpoint) } catch {
    throw new RealtimeConfigurationError('请填写百炼业务空间专属 WebSocket 服务地址（/api-ws/v1/live）')
  }
  if (!['wss:', 'ws:'].includes(endpoint.protocol) || !endpoint.pathname.endsWith('/api-ws/v1/live')) {
    throw new RealtimeConfigurationError('Qwen Audio Live 地址应为业务空间 WebSocket 地址，并以 /api-ws/v1/live 结尾')
  }
  if (!endpoint.searchParams.has('model')) endpoint.searchParams.set('model', connection.model)
}

function modelProfile() {
  return resolveRealtimeModelProfile(connection.model, 'qwen-audio-live', config.realtimeModelCatalogs)
}

export const qwenAudioLiveProvider = {
  key: 'qwen-audio-live',
  label: 'Qwen Audio Live',
  aliases: ['qwen-live', 'qwen-audio-3.1-live'],
  inputSampleRate: 16000,
  outputSampleRate: 24000,
  createProtocol: context => createQwenAudioLiveProtocol(context),
  capabilities: {
    acknowledgesSessionUpdate: true,
    singleResponseSlot: false,
    requiresResponseCreated: false,
    perResponseInstructions: false,
    conversationItemIdEcho: false,
    acknowledgesConversationItems: false,
    conversationItems: true,
    restoreConversationContext: false,
    automaticToolResponses: true,
    clientResponses: false,
    mutableSession: false,
    concurrentVoicePlayback: true,
    toolOutputsBeforeResponse: false,
    interruptionPlaysOut: true,
    pacedOutputAudio: true,
  },
  model: () => connection.model,
  modelProfile,
  modelCatalog: () => realtimeModelCatalog('qwen-audio-live', config.realtimeModelCatalogs).profiles,
  voice: () => connection.voice || null,
  isConfigured: () => connection.configured && Boolean(connection.endpoint),
  missingConfigurationMessage: '请配置百炼 API Key 和业务空间专属 Qwen Audio Live WebSocket 地址',
  connectTimeoutMessage: '连接 Qwen Audio Live 超时',
  validateSessionOptions: validateEndpoint,
  url: () => {
    const url = new URL(connection.endpoint)
    url.searchParams.set('model', connection.model)
    return url.toString()
  },
  headers: () => ({ Authorization: `Bearer ${connection.credential}` }),
  classifyError: message => {
    if (isRecoverableRealtimeInactivityError(message)) return 'inactivity'
    if (/unexpected server response: 429|concurrent[_ -]?sessions?/i.test(message)) return 'capacity_busy'
    if (/invalid[_ -]?api[_ -]?key|unexpected server response: (?:401|403)|model[_ -]?not[_ -]?found/i.test(message)) return 'fatal'
    return 'other'
  },
  buildSession: ({ agentContext, sessionOptions }) => ({
    model: SESSION_MODEL,
    instructions: buildFrontendInstructions(agentContext),
    modalities: ['text', 'audio'],
    voice: sessionOptions?.voice || connection.voice || undefined,
    turn_detection: { type: 'duplex' },
    delegation: { type: 'client' },
    tools: frontendTools(agentContext).map(tool => ({
      type: 'function',
      name: tool.function.name,
      description: tool.function.description,
      parameters: tool.function.parameters,
    })),
  }),
  buildSpeakResponse: text => ({ __liveSay: text }),
  buildResultInjection: text => ({ role: 'user', content: [{ type: 'input_text', text }] }),
  buildPermissionInjection: text => ({ role: 'user', content: [{ type: 'input_text', text }] }),
}
