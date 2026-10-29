import { config } from '../../core/config.mjs'
import {
  getRealtimeTools,
  buildFrontendInstructions,
} from '../frontend-tools.mjs'
import { cascadeRealtimeUrl } from '../cascade/server.mjs'
import { openAiCompatibleProtocol } from './openai-compatible-protocol.mjs'
import { dashscopeProvider } from './dashscope.mjs'

/**
 * Local open cascade frontend: VAD → pluggable STT → LLM → pluggable TTS,
 * served over the same Realtime protocol from a loopback WebSocket.
 */
export const cascadeProvider = {
  key: 'cascade',
  label: 'Cascade（本地级联）',
  inputSampleRate: 16000,
  outputSampleRate: 24000,
  protocol: {
    ...openAiCompatibleProtocol,
    playbackReceipt: event => ({
      type: 'conversation.playback',
      response_id: event.responseId,
      status: event.type.slice('playback.'.length),
      played_ms: event.playedMs,
    }),
  },

  capabilities: {
    playbackHistory: true,
    // Cascade recreates its local TTS session when the client changes voice.
    sessionOutputVoice: true,
  },

  model: () => [
    config.cascade.stt.model,
    config.cascade.llm.model,
    config.cascade.tts.model,
  ].join(' + '),
  voice: () => config.cascade.tts.voice,
  isConfigured: () => Boolean(
    (config.cascade?.stt?.provider === 'faster-whisper'
      ? config.cascade?.stt?.url
      : config.cascade?.stt?.apiKey)
    && config.cascade?.llm?.apiKey
    && (config.cascade?.tts?.local === true || config.cascade?.tts?.apiKey),
  ),
  missingKeyMessage: '请先配置 DASHSCOPE_API_KEY（或各 CASCADE_*_API_KEY）',
  connectTimeoutMessage: '连接本地级联语音服务超时',

  url: () => cascadeRealtimeUrl(),
  headers: () => ({}),
  classifyError: message => dashscopeProvider.classifyError(message),

  buildSession: ({ agentContext, sessionOptions }) => ({
    playback_tracking: true,
    instructions: buildFrontendInstructions(agentContext),
    tools: getRealtimeTools(),
    modalities: agentContext?.textOnly === true ? ['text'] : ['text', 'audio'],
    ...(String(sessionOptions?.voice || '').trim()
      ? { voice: String(sessionOptions.voice).trim() }
      : {}),
  }),

  buildSpeakResponse: (content, { textOnly = false } = {}) => ({
    cascade_mode: 'speak',
    modalities: textOnly ? ['text'] : ['text', 'audio'],
    content,
  }),

  buildResultInjection: (content, options) => (
    dashscopeProvider.buildResultInjection(content, options)
  ),

  buildPermissionInjection: (permission, options) => (
    dashscopeProvider.buildPermissionInjection(permission, options)
  ),
}
