import { dirname, resolve } from 'path'
import { existsSync } from 'node:fs'
import { resolveRuntimePaths } from '../../../shared/runtime-paths.mjs'
import { fileURLToPath } from 'url'
import {
  defaultBackendWorkspace,
  loadRuntimeEnvironment,
} from '../../../shared/runtime-environment.mjs'
import {
  backendDefinition,
  backendNames,
  effectiveBackendPermissionMode,
  normalizeBackendProtocol,
  resolveBackendOwnership,
} from '../../../shared/backend-catalog.mjs'
import {
  resolveRealtimeFrontendConfiguration,
} from '../../../shared/realtime-provider-catalog.mjs'
import { resolveCascadeTtsPluginConfig } from '../../../shared/cascade-tts-plugins.mjs'
import { normalizeQwenAudio31AsrModel } from '../../../shared/qwen-audio-3.1.mjs'
import { resolveDomainLibraryEnabled } from '../../../shared/domain-library-policy.mjs'
import { resolveLiveAvatarConfig } from '../avatar/config.mjs'
import {
  REALTIME_PROVIDERS,
  realtimeSettingsFromEnvironment,
  realtimeSettingsConnection,
} from '../../../shared/realtime-provider-definitions.mjs'
import {
  loadFrontendProfile,
  resolveFrontendProfileConfiguration,
} from './frontend-profile.mjs'
import { resolveWebSearchConfiguration } from '../../../shared/web-search-configuration.mjs'
export { resolveWebSearchConfiguration } from '../../../shared/web-search-configuration.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const sourceRoot = resolve(here, '../../..')
const root = process.env.QWEN_AUDIO_AGENT_RUNTIME_ROOT || sourceRoot
const runtimeEnvironment = loadRuntimeEnvironment({ root })

export function numberSetting(value, fallback, {
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
} = {}) {
  if (value === null || value === undefined) return fallback
  const source = typeof value === 'string' ? value.trim() : value
  if (source === '') return fallback
  const parsed = Number(source)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function featureEnabled(value) {
  return !['0', 'false', 'no', 'off'].includes(
    String(value || '').trim().toLowerCase(),
  )
}

export function resolveDisabledFrontendTools(env = process.env) {
  return [
    ...(!featureEnabled(env.QWEN_AUDIO_SCHEDULE_TOOL_ENABLED)
      ? ['schedule_reminder'] : []),
    ...(!featureEnabled(env.QWEN_AUDIO_WEB_TOOLS_ENABLED)
      ? ['web_search', 'fetch_url'] : []),
    ...(!featureEnabled(env.QWEN_AUDIO_KNOWLEDGE_TOOL_ENABLED)
      ? ['knowledge'] : []),
    ...(!featureEnabled(env.QWEN_AUDIO_NOTES_TOOL_ENABLED)
      ? ['notes'] : []),
    ...(!featureEnabled(env.QWEN_AUDIO_RECALL_TOOL_ENABLED)
      ? ['recall'] : []),
  ]
}

// GPT-Live 1 timing overrides in milliseconds; a key left unset keeps the
// adapter's default. The floor keeps an idle timer from never ending a turn.
const GPT_LIVE_1_TIMING_SETTINGS = Object.freeze({
  outputIdleMs: 'GPT_LIVE_1_OUTPUT_IDLE_MS',
  wordGapMs: 'GPT_LIVE_1_WORD_GAP_MS',
  inputSegmentGapMs: 'GPT_LIVE_1_INPUT_SEGMENT_GAP_MS',
  inputIdleMs: 'GPT_LIVE_1_INPUT_IDLE_MS',
})

export function resolveGptLive1Timing(env = process.env) {
  return Object.fromEntries(Object.entries(GPT_LIVE_1_TIMING_SETTINGS)
    .map(([key, name]) => [key, numberSetting(env[name], undefined, { min: 100, max: 10_000 })])
    .filter(([, value]) => value !== undefined))
}

export function resolveBackendWorkspace(
  protocol,
  env = process.env,
  configDirectory = runtimeEnvironment.dataDirectory,
) {
  const definition = backendDefinition(protocol)
  if (!definition?.workspaceEnvironment) {
    throw new Error(`后台 ${protocol} 没有 workspace 配置`)
  }
  const configured = env[definition.workspaceEnvironment]
  return configured
    ? resolve(root, configured)
    : defaultBackendWorkspace(configDirectory)
}

export function resolveAcpArgs(value) {
  return resolveCommandArgs(value, 'ACP_ARGS')
}

export function resolveCommandArgs(value, label = 'ARGS') {
  const source = String(value || '').trim()
  if (!source) return []
  if (source.startsWith('[')) {
    let parsed
    try {
      parsed = JSON.parse(source)
    } catch {
      throw new Error(`${label} 不是有效的 JSON 数组`)
    }
    if (!Array.isArray(parsed) || parsed.some(item => typeof item !== 'string')) {
      throw new Error(`${label} 必须是字符串组成的 JSON 数组`)
    }
    return parsed
  }
  return source.split(/\s+/)
}

function backendModelName(value) {
  const model = String(value || '').trim()
  const separator = model.indexOf('/')
  return separator >= 0 ? model.slice(separator + 1) : model
}

export function resolveBackendModels(env = process.env) {
  const configured = String(
    env.QWEN_AUDIO_AGENT_BACKEND_MODEL || '',
  ).trim()
  const common = configured.toLowerCase() === 'auto' ? '' : configured
  const name = backendModelName(common)
  return {
    common,
    openCode: common ? `alibaba-cn/${name}` : '',
    openClaw: common ? `bailian/${name}` : '',
    qoder: common,
    qwen: common,
    minimax: common,
    kimi: common,
    hermes: common,
    codeBuddy: common,
    codex: common,
    claude: common,
    deepSeekHarness: String(
      common || env.DEEPSEEK_HARNESS_MODEL || '',
    ).trim(),
    pi: common,
    muse: common,
    acp: common,
    llm: common,
  }
}

function defaultLlmBaseUrl(env = process.env) {
  if (String(env.OPENAI_API_KEY || '').trim()
    && !String(env.DASHSCOPE_API_KEY || '').trim()) {
    return 'https://api.openai.com/v1'
  }
  return 'https://dashscope.aliyuncs.com/compatible-mode/v1'
}

const configuredAgentProtocol = normalizeBackendProtocol(
  process.env.AGENT_PROTOCOL,
)
const configuredBackendDefinition = backendDefinition(configuredAgentProtocol)
if (configuredAgentProtocol && !configuredBackendDefinition) {
  throw new Error(
    `不支持的后台 Agent：${configuredAgentProtocol}`
    + `（可选 ${backendNames().join('、')}）`,
  )
}
const backendOwnership = configuredAgentProtocol
  ? resolveBackendOwnership(configuredAgentProtocol, {
      baseUrlConfigured: Boolean(
        configuredBackendDefinition.baseUrlEnvironment
        && String(
          process.env[configuredBackendDefinition.baseUrlEnvironment] || '',
        ).trim()
      ),
      requestedOwnership: process.env.QWEN_AUDIO_AGENT_BACKEND_OWNERSHIP,
    })
  : 'owned'
const backendModels = resolveBackendModels()
const museArgs = resolveCommandArgs(process.env.MUSE_CODE_ARGS, 'MUSE_CODE_ARGS')
const museConfiguredWorkspace = String(
  process.env.MUSE_CODE_WORKSPACE || '',
).trim()
const museHostWorkspace = resolveBackendWorkspace('muse')
const museWorkspaceRoot = museConfiguredWorkspace
  ? process.platform === 'win32'
    ? museConfiguredWorkspace
    : resolve(root, museConfiguredWorkspace)
  : museHostWorkspace
const managedOpenClawBailian = (
  configuredAgentProtocol === 'openclaw'
  && Boolean(backendModels.common)
  && Boolean(process.env.DASHSCOPE_API_KEY)
  && !process.env.OPENCLAW_CONFIG_PATH
)
const requestedBackendPermissionMode = String(
  process.env.QWEN_AUDIO_AGENT_BACKEND_PERMISSION_MODE || 'native',
).toLowerCase()
if (
  configuredAgentProtocol
  && !['native', 'full'].includes(requestedBackendPermissionMode)
) {
  throw new Error(
    `不支持的后台权限模式：${requestedBackendPermissionMode}（可选 native、full）`,
  )
}
// 无权限审批机制的后台（alwaysFullPermission，如 Pi）无论配置什么都以
// full 运行，这里直接归一化为真实生效的模式，健康状态据此上报。
const backendPermissionMode = effectiveBackendPermissionMode(
  configuredAgentProtocol,
  requestedBackendPermissionMode,
)
const requestedAgentProtocol = configuredAgentProtocol
const sharedBackendAgent = String(
  process.env.QWEN_AUDIO_AGENT_BACKEND_AGENT || '',
).trim()
function legacyBackendAgent(value, legacyDefault) {
  const selected = String(value || '').trim()
  return selected === legacyDefault ? 'qwen-audio-agent-backend' : selected
}

export function resolveOpenCodeCoordinatorAgent(env = process.env) {
  const selected = String(
    env.QWEN_AUDIO_AGENT_BACKEND_AGENT
    || env.OPENCODE_COORDINATOR_AGENT
    || '',
  ).trim()
  return [
    'qwen-audio-agent-backend',
    'qwen-audio-agent-coordinator',
  ].includes(selected) ? '' : selected
}

const realtimeFrontend = resolveRealtimeFrontendConfiguration(process.env)
const webSearch = resolveWebSearchConfiguration(process.env)
const loadedFrontendProfile = loadFrontendProfile({
  filePath: process.env.QWEN_AUDIO_FRONTEND_PROFILE,
})
const frontendProfileConfiguration = resolveFrontendProfileConfiguration({
  profile: loadedFrontendProfile,
  env: process.env,
  defaultAssistantProfilePath: runtimeEnvironment.assistantProfilePath,
  baseDirectory: root,
})

export function resolveCascadeTtsConfig(env = process.env, sharedKey = '') {
  return resolveCascadeTtsPluginConfig(env, sharedKey)
}

export const DEFAULT_CASCADE_DASHSCOPE_WS_URL =
  'wss://dashscope.aliyuncs.com/api-ws/v1/inference'
export const DEFAULT_R2T2_ASR_URL = 'ws://127.0.0.1:8272/asr_stream_api_v1'

export function resolveCascadeDashScopeWsUrl(env = process.env) {
  return env.CASCADE_DASHSCOPE_WS_URL || DEFAULT_CASCADE_DASHSCOPE_WS_URL
}

function normalizeMingAsrModel(raw) {
  const value = String(raw || '').trim()
  const key = value.toLowerCase()
  if (!key || key === 'tiny' || key === 'asr-tiny' || key === 'ming-3.0-asr-tiny') {
    return 'inclusionAI/Ming-3.0-asr-tiny'
  }
  if (key === 'flash' || key === 'audio-flash' || key === 'ming-3.0-audio-flash') {
    return 'inclusionAI/Ming-3.0-audio-flash'
  }
  if (key === 'audio-tiny' || key === 'ming-3.0-audio-tiny') {
    return 'inclusionAI/Ming-3.0-audio-tiny'
  }
  return value
}

function resolveCascadeStt(env, sharedKey) {
  const provider = (env.CASCADE_STT_PROVIDER || 'dashscope').toLowerCase()
  const sidecar = {
    firered: { model: 'FireRedASR2-AED', url: env.FIRERED_ASR_URL || '' },
    hojo: { model: 'HojoAI/Hojo-ASR-Multi-V1', url: env.HOJO_ASR_URL || '' },
    ming: {
      model: normalizeMingAsrModel(env.MING_ASR_MODEL || 'inclusionAI/Ming-3.0-asr-tiny'),
      url: env.MING_ASR_URL || '',
    },
    r2t2: {
      model: 'netease-youdao/Confucius4-R2T2',
      url: env.R2T2_ASR_URL || DEFAULT_R2T2_ASR_URL,
    },
  }[provider] || { model: 'qwen-audio-3.0-asr-flash-streaming', url: '' }
  const rawModel = env.CASCADE_STT_MODEL || sidecar.model
  return {
    provider,
    // DashScope inference duplex ASR。默认仍是 qwen-audio-3.0-asr-flash-streaming。
    // 3.1 流式与 message 可用 CASCADE_STT_MODEL=3.1-streaming / 3.1-message。
    // qwen-audio-3.1-asr-flash 与 filetrans 是 HTTP，不能放进这条 WebSocket。
    // fun-asr-realtime 仍可用但部分快照将下线；qwen3-asr-flash(-realtime) 非此协议。
    // R2T2 是国内可自托管的真流式 sidecar，不替换默认 DashScope。
    model: provider === 'ming'
      ? normalizeMingAsrModel(rawModel)
      : provider === 'dashscope'
        ? normalizeQwenAudio31AsrModel(rawModel)
        : rawModel,
    apiKey: provider === 'r2t2'
      ? (env.R2T2_SECRET_KEY || env.CASCADE_STT_API_KEY || '')
      : (env.CASCADE_STT_API_KEY || sharedKey),
    url: env.CASCADE_STT_URL || sidecar.url,
    sampleRate: numberSetting(env.CASCADE_STT_SAMPLE_RATE, 16000, {
      min: 8000,
      max: 48000,
    }),
    language: env.CASCADE_STT_LANGUAGE || (provider === 'r2t2' ? 'Chinese' : ''),
    context: env.CASCADE_STT_CONTEXT || env.MING_ASR_CONTEXT || env.R2T2_CONTEXT || '',
  }
}

export function resolveCascadeConfig(env = process.env) {
  const localVadModel = resolve(resolveRuntimePaths({ env }).modelDirectory, 'silero-vad', 'silero_vad.onnx')
  const vadModelPath = env.CASCADE_VAD_MODEL_PATH || (existsSync(localVadModel) ? localVadModel : resolve(root, 'models/silero-vad/silero_vad.onnx'))
  const localTurnModel = resolve(resolveRuntimePaths({ env }).modelDirectory, 'smart-turn', 'smart-turn-v3.2-cpu.onnx')
  const turnModelPath = env.CASCADE_SMART_TURN_MODEL_PATH || (existsSync(localTurnModel) ? localTurnModel : resolve(root, 'models/smart-turn/smart-turn-v3.2-cpu.onnx'))
  const sharedKey = env.QWEN_AUDIO_REALTIME_API_KEY || env.DASHSCOPE_API_KEY || ''
  return {
    host: '127.0.0.1',
    port: numberSetting(env.CASCADE_PORT, 0, { min: 0, max: 65535 }),
    dashscopeWsUrl: resolveCascadeDashScopeWsUrl(env),
    dashscopeWorkspaceId: String(env.DASHSCOPE_WORKSPACE_ID || env.SFM_WORKSPACE_ID || '').trim(),
    dashscopeRegion: String(env.DASHSCOPE_REGION || 'cn-beijing').trim() || 'cn-beijing',
    stt: resolveCascadeStt(env, sharedKey),
    llm: {
      baseUrl: (
        env.CASCADE_LLM_BASE_URL
        || 'https://dashscope.aliyuncs.com/compatible-mode/v1'
      ).replace(/\/+$/, ''),
      model: env.CASCADE_LLM_MODEL || 'qwen-flash',
      apiKey: env.CASCADE_LLM_API_KEY || sharedKey,
      maxTokens: numberSetting(
        env.CASCADE_LLM_MAX_TOKENS,
        500,
        { min: 50, max: 4000 },
      ),
    },
    turnContext: {
      provider: (env.CASCADE_TURN_CONTEXT_PROVIDER || 'none').toLowerCase(),
      url: (env.CASCADE_TURN_CONTEXT_URL || '').replace(/\/+$/, ''),
      apiKey: env.CASCADE_TURN_CONTEXT_API_KEY || '',
      minChars: numberSetting(env.CASCADE_TURN_CONTEXT_MIN_CHARS, 6, { min: 1, max: 200 }),
      requestTimeoutMs: numberSetting(env.CASCADE_TURN_CONTEXT_REQUEST_TIMEOUT_MS, 1000, { min: 50, max: 10000 }),
      deadlineMs: numberSetting(env.CASCADE_TURN_CONTEXT_DEADLINE_MS, 250, { min: 0, max: 2000 }),
    },
    tts: resolveCascadeTtsConfig(env, sharedKey),
    turnDetection: {
      provider: ['auto', 'off', 'smart-turn'].includes(env.CASCADE_TURN_DETECTION) ? env.CASCADE_TURN_DETECTION : 'auto',
      modelPath: turnModelPath,
      threshold: numberSetting(env.CASCADE_SMART_TURN_THRESHOLD, 0.5, { min: 0.01, max: 0.99 }),
      timeoutMs: numberSetting(env.CASCADE_SMART_TURN_TIMEOUT_MS, 1000, { min: 100, max: 5000 }),
      maxWaitMs: numberSetting(env.CASCADE_SMART_TURN_MAX_WAIT_MS, 2000, { min: 100, max: 5000 }),
    },
    vad: {
      provider: ['silero', 'energy', 'auto'].includes(env.CASCADE_VAD_PROVIDER) ? env.CASCADE_VAD_PROVIDER : 'auto',
      modelPath: vadModelPath,
      speechThreshold: numberSetting(env.CASCADE_VAD_SPEECH_THRESHOLD, 0.5, { min: 0.01, max: 0.99 }),
      threshold: numberSetting(
        env.CASCADE_VAD_THRESHOLD,
        0.012,
        { min: 0.001, max: 0.5 },
      ),
      hangThreshold: numberSetting(
        env.CASCADE_VAD_HANG_THRESHOLD,
        0,
        { min: 0, max: 0.5 },
      ),
      minSpeechMs: numberSetting(
        env.CASCADE_VAD_MIN_SPEECH_MS,
        180,
        { min: 40, max: 2000 },
      ),
      silenceMs: numberSetting(
        env.CASCADE_VAD_SILENCE_MS,
        1100,
        { min: 200, max: 5000 },
      ),
      maxSpeechMs: numberSetting(
        env.CASCADE_VAD_MAX_SPEECH_MS,
        12000,
        { min: 0, max: 120000 },
      ),
    },
  }
}

const realtimeSettings = realtimeSettingsFromEnvironment(
  realtimeFrontend.active.provider === 'cascade'
    ? { ...process.env, QWEN_AUDIO_REALTIME_PROVIDER: 'dashscope' }
    : process.env,
)
const realtimeConnections = Object.fromEntries(REALTIME_PROVIDERS.map(provider => [
  provider.key,
  realtimeSettingsConnection({ ...realtimeSettings, realtimeProvider: provider.key }),
]))

export const config = {
  root,
  configDirectory: runtimeEnvironment.configDirectory,
  dataDirectory: runtimeEnvironment.dataDirectory,
  stateDirectory: runtimeEnvironment.stateDirectory,
  cacheDirectory: runtimeEnvironment.cacheDirectory,
  modelDirectory: runtimeEnvironment.modelDirectory,
  host: process.env.HOST || '127.0.0.1',
  // PORT=0 lets an embedded host (e.g. the desktop app) fall back to a
  // random loopback port and learn it from the child process report.
  port: String(process.env.PORT || '').trim() === '0'
    ? 0
    : numberSetting(process.env.PORT, 3101, { min: 1, max: 65535 }),
  audioProvider: realtimeFrontend.active.provider,
  liveavatar: resolveLiveAvatarConfig(),
  realtimeModelCatalogs: realtimeFrontend.modelCatalogs,
  realtimeConfigSignature: realtimeFrontend.active.signature,
  realtimeCredential: realtimeFrontend.credential,
  realtimeEndpoint: realtimeFrontend.active.endpoint,
  realtimeModel: realtimeFrontend.active.model,
  realtimeVoice: realtimeFrontend.active.voice,
  cascade: resolveCascadeConfig(),
  // User-managed huggingface/speech-to-speech OpenAI Realtime endpoint. The
  // pipeline owns its STT, LLM, TTS and voice configuration; Gateway only
  // connects to the endpoint and supplies the shared frontend instructions and
  // tools for each realtime Session.
  speechToSpeechRealtimeUrl: realtimeConnections['speech-to-speech'].endpoint,
  // Do not advertise a local service merely because a default endpoint
  // exists. It becomes selectable when the user explicitly configures it or
  // chooses it as the active frontend.
  speechToSpeechConfigured: Boolean(realtimeSettings.speechToSpeechRealtimeUrl) || realtimeFrontend.active.provider === 'speech-to-speech',
  // The upstream WebSocket does not require authentication. This optional
  // credential is useful only when users put it behind an authenticated proxy.
  speechToSpeechAuthToken: realtimeConnections['speech-to-speech'].credential,
  // User-managed MiniCPM-o 4.5 audio full-duplex Realtime endpoint.
  miniCpmORealtimeUrl: realtimeConnections['minicpm-o'].endpoint,
  miniCpmOAuthToken: realtimeConnections['minicpm-o'].credential,
  miniCpmOConfigured: Boolean(realtimeSettings.miniCpmORealtimeUrl) || realtimeFrontend.active.provider === 'minicpm-o',
  audioModel: realtimeConnections['dashscope'].model,
  audioVoice: realtimeConnections['dashscope'].voice,
  dashscopeApiKey: realtimeConnections['dashscope'].credential,
  audioRealtimeBaseUrl: realtimeConnections['dashscope'].endpoint,
  stepfunApiKey: realtimeConnections['stepfun'].credential,
  stepfunRealtimeUrl: realtimeConnections['stepfun'].endpoint,
  stepfunModel: realtimeConnections['stepfun'].model,
  stepfunVoice: realtimeConnections['stepfun'].voice,
  openaiApiKey: realtimeConnections['gpt-live'].credential,
  gptLiveRealtimeUrl: realtimeConnections['gpt-live'].endpoint,
  gptLiveModel: realtimeConnections['gpt-live'].model,
  gptLiveVoice: realtimeConnections['gpt-live'].voice,
  googleApiKey: realtimeConnections['google-live'].credential,
  googleLiveRealtimeUrl: realtimeConnections['google-live'].endpoint,
  googleLiveModel: realtimeConnections['google-live'].model,
  googleLiveVoice: realtimeConnections['google-live'].voice,
  voiceStudioEnabled: String(process.env.QWEN_AUDIO_VOICE_STUDIO || 'on').toLowerCase() !== 'off',
  voiceProfileDir: resolve(runtimeEnvironment.configDirectory, 'voice-profiles'),
  personsDir: resolve(runtimeEnvironment.configDirectory, 'persons'),
  voicePresetDir: resolve(root, 'config/voice-presets'),
  doubaoApiKey: realtimeConnections['doubao-seeduplex'].credential,
  doubaoSeeduplexRealtimeUrl: realtimeConnections['doubao-seeduplex'].endpoint,
  doubaoSeeduplexModel: realtimeConnections['doubao-seeduplex'].model,
  doubaoSeeduplexVoice: realtimeConnections['doubao-seeduplex'].voice,
  // The Responses model GPT-Live 1 delegates reasoning and tool calls to.
  gptLive1DelegationModel: String(process.env.GPT_LIVE_1_DELEGATION_MODEL || '').trim(),
  gptLive1Timing: resolveGptLive1Timing(),
  webSearchProvider: webSearch.provider,
  webSearchMcpUrl: webSearch.mcpUrl,
  webSearchMcpToken: webSearch.mcpToken,
  webSearchMcpTool: webSearch.mcpTool,
  frontendDisabledTools: resolveDisabledFrontendTools(process.env),
  frontendProfile: frontendProfileConfiguration.frontendProfile,
  frontendMcpConfigPath: frontendProfileConfiguration.frontendMcpConfigPath,
  frontendOpenApiConfigPath: frontendProfileConfiguration.frontendOpenApiConfigPath,
  allowedOrigins: String(process.env.QWEN_AUDIO_AGENT_ALLOWED_ORIGINS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean),
  authSecret: process.env.QWEN_AUDIO_AGENT_AUTH_SECRET || '',
  identityMode: (
    process.env.QWEN_AUDIO_AGENT_IDENTITY_MODE || 'personal'
  ).toLowerCase() === 'browser' ? 'browser' : 'personal',
  personalOwnerId: process.env.QWEN_AUDIO_AGENT_PERSONAL_OWNER_ID || 'user_personal',
  agentProtocol: requestedAgentProtocol,
  backendOwnership,
  backendPermissionMode,
  agentTimeoutMs: numberSetting(process.env.AGENT_TIMEOUT_MS, 300000, { min: 10000 }),
  // Per-backend option namespaces keyed by driver id. AgentClient merges the
  // selected namespace with optional overrides, so adding a backend only
  // requires appending one entry here.
  backends: {
    opencode: {
      baseUrl: (
        process.env.OPENCODE_BASE_URL
        || 'http://127.0.0.1:4096'
      ).replace(/\/+$/, ''),
      model: backendModels.openCode,
      directory: resolveBackendWorkspace('opencode'),
      coordinatorAgent: resolveOpenCodeCoordinatorAgent(),
    },
    openclaw: {
      baseUrl: (
        process.env.OPENCLAW_BASE_URL
        || 'http://127.0.0.1:18789'
      ).replace(/\/+$/, ''),
      token: (
        process.env.OPENCLAW_GATEWAY_TOKEN
        || process.env.AGENT_API_KEY
        || ''
      ),
      tokenFile: (
        process.env.OPENCLAW_GATEWAY_TOKEN_FILE
        || resolve(runtimeEnvironment.openClawStateDirectory, 'gateway-token')
      ),
      model: backendModels.openClaw,
      directory: resolveBackendWorkspace('openclaw'),
      cliPath: String(process.env.OPENCLAW_ACP_BIN || '').trim(),
      coordinatorAgent: (
        sharedBackendAgent
        || legacyBackendAgent(
          process.env.OPENCLAW_COORDINATOR_AGENT,
          'voice-coordinator',
        )
        || (managedOpenClawBailian ? 'qwen-audio-agent-backend' : '')
      ),
    },
    qoder: {
      model: String(backendModels.qoder).trim(),
      directory: resolveBackendWorkspace('qoder'),
      cliPath: String(
        process.env.QODERCLI_PATH || process.env.QODER_CLI_PATH || '',
      ).trim(),
      configDirectory: process.env.QODER_CONFIG_DIR
        ? resolve(process.env.QODER_CONFIG_DIR)
        : '',
    },
    qwen: {
      model: String(backendModels.qwen).trim(),
      directory: resolveBackendWorkspace('qwen'),
      cliPath: String(process.env.QWEN_CODE_BIN || '').trim(),
    },
    minimax: {
      model: String(backendModels.minimax).trim(),
      directory: resolveBackendWorkspace('minimax'),
      cliPath: String(process.env.MINIMAX_CODE_BIN || '').trim(),
    },
    kimi: {
      model: String(backendModels.kimi).trim(),
      directory: resolveBackendWorkspace('kimi'),
      cliPath: String(process.env.KIMI_CODE_BIN || '').trim(),
    },
    hermes: {
      model: String(backendModels.hermes).trim(),
      directory: resolveBackendWorkspace('hermes'),
      cliPath: String(process.env.HERMES_BIN || '').trim(),
    },
    codebuddy: {
      model: String(backendModels.codeBuddy).trim(),
      modelUrl: (
        process.env.CODEBUDDY_MODEL_URL
        || (backendModels.common ? (
          process.env.DASHSCOPE_WORKSPACE_ID
            ? `https://${process.env.DASHSCOPE_WORKSPACE_ID}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions`
            : 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
        ) : '')
      ),
      directory: resolveBackendWorkspace('codebuddy'),
      cliPath: String(process.env.CODEBUDDY_BIN || '').trim(),
    },
    codex: {
      model: String(backendModels.codex).trim(),
      modelUrl: (
        process.env.CODEX_BASE_URL
        || (backendModels.common ? (
          process.env.DASHSCOPE_WORKSPACE_ID
            ? `https://${process.env.DASHSCOPE_WORKSPACE_ID}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`
            : 'https://dashscope.aliyuncs.com/compatible-mode/v1'
        ) : '')
      ).replace(/\/+$/, ''),
      directory: resolveBackendWorkspace('codex'),
      cliPath: String(process.env.CODEX_ACP_BIN || '').trim(),
    },
    claude: {
      model: String(backendModels.claude).trim(),
      directory: resolveBackendWorkspace('claude'),
      cliPath: String(process.env.CLAUDE_CODE_ACP_BIN || '').trim(),
      claudeExecutable: String(
        process.env.CLAUDE_CODE_EXECUTABLE || '',
      ).trim(),
      configDirectory: process.env.CLAUDE_CONFIG_DIR
        ? resolve(process.env.CLAUDE_CONFIG_DIR)
        : '',
    },
    deepseek: {
      model: backendModels.deepSeekHarness,
      directory: resolveBackendWorkspace('deepseek'),
      cliPath: String(
        process.env.DEEPSEEK_HARNESS_ACP_BIN
        || process.env.DEEPSEEK_HARNESS_BIN
        || '',
      ).trim(),
      sessionRoot: resolve(
        runtimeEnvironment.configDirectory,
        'backends/deepseek-harness/sessions',
      ),
    },
    pi: {
      model: String(backendModels.pi).trim(),
      directory: resolveBackendWorkspace('pi'),
      cliPath: String(process.env.PI_ACP_BIN || '').trim(),
    },
    muse: {
      model: String(backendModels.muse).trim(),
      directory: museHostWorkspace,
      workspaceRoot: museWorkspaceRoot,
      museBin: String(process.env.MUSE_CODE_BIN || 'muse').trim() || 'muse',
      ...(museArgs.length ? { args: museArgs } : {}),
    },
    acp: {
      model: String(backendModels.acp).trim(),
      directory: resolveBackendWorkspace('acp'),
      cliPath: String(process.env.ACP_COMMAND || '').trim(),
      args: resolveAcpArgs(process.env.ACP_ARGS),
      label: String(process.env.ACP_LABEL || 'ACP Agent').trim() || 'ACP Agent',
      coordinatorAgent: String(process.env.ACP_COORDINATOR_AGENT || '').trim(),
    },
    llm: {
      model: String(backendModels.llm).trim(),
      baseUrl: String(
        process.env.QWEN_AUDIO_AGENT_LLM_BASE_URL
        || process.env.OPENAI_BASE_URL
        || process.env.DASHSCOPE_BASE_URL
        || defaultLlmBaseUrl(),
      ).trim().replace(/\/+$/, ''),
      apiKey: String(
        process.env.QWEN_AUDIO_AGENT_LLM_API_KEY
        || process.env.DASHSCOPE_API_KEY
        || process.env.OPENAI_API_KEY
        || '',
      ).trim(),
      systemPrompt: String(
        process.env.QWEN_AUDIO_AGENT_LLM_SYSTEM_PROMPT || '',
      ).trim(),
    },
  },
  announceIntoContext: (
    String(process.env.QWEN_AUDIO_AGENT_ANNOUNCE_INTO_CONTEXT || 'true').toLowerCase()
    === 'true'
  ),
  resultContextMaxChars: numberSetting(
    process.env.QWEN_AUDIO_AGENT_RESULT_CONTEXT_MAX_CHARS,
    6000,
    { min: 256 },
  ),
  announcementBatchMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_ANNOUNCEMENT_BATCH_MS,
    120,
    { min: 0, max: 1000 },
  ),
  announcementMaxBatchItems: numberSetting(
    process.env.QWEN_AUDIO_AGENT_ANNOUNCEMENT_MAX_BATCH_ITEMS,
    8,
    { min: 1, max: 32 },
  ),
  announcementQuietMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_ANNOUNCEMENT_QUIET_MS,
    350,
    { min: 0, max: 2000 },
  ),
  announcementAcknowledgementTimeoutMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_ANNOUNCEMENT_ACK_TIMEOUT_MS,
    120_000,
    { min: 10_000 },
  ),
  announcementMaxRetryAttempts: numberSetting(
    process.env.QWEN_AUDIO_AGENT_ANNOUNCEMENT_MAX_RETRIES,
    8,
    { min: 1, max: 32 },
  ),
  frontendPromptDir: process.env.QWEN_AUDIO_AGENT_FRONTEND_PROMPT_DIR
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_FRONTEND_PROMPT_DIR)
    : resolve(root, 'config/frontend-agent'),
  assistantProfilePath: frontendProfileConfiguration.assistantProfilePath,
  frontendMemoryPath: process.env.QWEN_AUDIO_AGENT_MEMORY_PATH
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_MEMORY_PATH)
    : process.env.QWEN_AUDIO_AGENT_FRONTEND_MEMORY_PATH
      ? resolve(root, process.env.QWEN_AUDIO_AGENT_FRONTEND_MEMORY_PATH)
    : runtimeEnvironment.frontendMemoryPath,
  frontendNotesPath: process.env.QWEN_AUDIO_AGENT_FRONTEND_NOTES_PATH
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_FRONTEND_NOTES_PATH)
    : runtimeEnvironment.frontendNotesPath,
  userModelPath: process.env.QWEN_AUDIO_AGENT_USER_MODEL_PATH
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_USER_MODEL_PATH)
    : process.env.QWEN_AUDIO_AGENT_USER_PROFILE_PATH
      ? resolve(root, process.env.QWEN_AUDIO_AGENT_USER_PROFILE_PATH)
    : runtimeEnvironment.userModelPath,
  taskStatePath: process.env.QWEN_AUDIO_AGENT_TASK_STATE_PATH
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_TASK_STATE_PATH)
    : runtimeEnvironment.taskStatePath,
  backendSessionStatePath: process.env.QWEN_AUDIO_AGENT_BACKEND_SESSION_STATE_PATH
    ? resolve(root, process.env.QWEN_AUDIO_AGENT_BACKEND_SESSION_STATE_PATH)
    : resolve(runtimeEnvironment.configDirectory, 'state/acp-sessions.json'),
  taskTerminalTtlMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_TASK_TERMINAL_TTL_MS,
    86_400_000,
    { min: 60_000 },
  ),
  taskPendingNotificationTtlMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_TASK_NOTIFICATION_TTL_MS,
    604_800_000,
    { min: 60_000 },
  ),
  taskNotificationClaimTtlMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_TASK_NOTIFICATION_CLAIM_TTL_MS,
    60_000,
    { min: 5_000 },
  ),
  maxTerminalTasksPerOwner: numberSetting(
    process.env.QWEN_AUDIO_AGENT_MAX_TERMINAL_TASKS_PER_OWNER,
    100,
    { min: 10 },
  ),
  taskMaxConcurrent: numberSetting(
    process.env.QWEN_AUDIO_AGENT_TASK_MAX_CONCURRENT,
    1,
    { min: 1, max: 64 },
  ),
  taskMaxConcurrentPerOwner: numberSetting(
    process.env.QWEN_AUDIO_AGENT_TASK_MAX_CONCURRENT_PER_OWNER,
    1,
    { min: 1, max: 16 },
  ),
  conversationSessionTtlMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_SESSION_TTL_MS,
    21_600_000,
    { min: 60_000 },
  ),
  maxConversationSessions: numberSetting(
    process.env.QWEN_AUDIO_AGENT_MAX_SESSIONS,
    500,
    { min: 10 },
  ),
  // Zero keeps explicit personal memories until the user removes them.
  frontendMemoryOwnerTtlMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_MEMORY_OWNER_TTL_MS,
    0,
    { min: 0 },
  ),
  maxFrontendMemoryOwners: numberSetting(
    process.env.QWEN_AUDIO_AGENT_MAX_MEMORY_OWNERS,
    1000,
    { min: 10 },
  ),
  // Session-end automatic memory extraction (invisible memory, issue #92).
  // Runs one stateless request against a lightweight OpenAI-compatible text
  // model after a voice session closes; silently disabled without an API key
  // so local speech-to-speech setups degrade without a sound.
  memoryAutoEnabled: String(
    process.env.QWEN_AUDIO_MEMORY_AUTO || 'on',
  ).toLowerCase() !== 'off',
  memoryModel: String(process.env.QWEN_AUDIO_MEMORY_MODEL || '').trim()
    || 'qwen-flash',
  memoryBaseUrl: (
    process.env.QWEN_AUDIO_MEMORY_BASE_URL
    || 'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/+$/, ''),
  memoryApiKey: process.env.QWEN_AUDIO_MEMORY_API_KEY
    || process.env.DASHSCOPE_API_KEY
    || '',
  memoryAuditPath: resolve(
    runtimeEnvironment.configDirectory,
    'memory-audit.jsonl',
  ),
  configDirectory: runtimeEnvironment.configDirectory,
  memoryProvider: String(process.env.MEMORY_PROVIDER || 'local').trim().toLowerCase(),
  knowledgeProvider: String(process.env.KNOWLEDGE_PROVIDER || 'local').trim().toLowerCase(),
  knowledgeDir: process.env.KNOWLEDGE_DIR
    ? resolve(process.env.KNOWLEDGE_DIR)
    : runtimeEnvironment.knowledgeDir,
  knowledgeDefaultKbId: process.env.KNOWLEDGE_DEFAULT_KB || 'default',
  // Desktop exposes a library tab out of the box; other hosts stay opt-in.
  // An explicit QWEN_AUDIO_DOMAIN_LIBRARY=off always overrides the host default.
  domainLibraryEnabled: resolveDomainLibraryEnabled(process.env),
  domainDocumentDirectory: resolve(
    runtimeEnvironment.dataDirectory,
    'knowledge/documents',
  ),
  domainIndexPath: resolve(
    runtimeEnvironment.dataDirectory,
    'knowledge/index.json',
  ),
  contentDir: process.env.CONTENT_DIR
    ? resolve(process.env.CONTENT_DIR)
    : runtimeEnvironment.contentDir,
  capabilitiesDir: process.env.CAPABILITIES_DIR
    ? resolve(process.env.CAPABILITIES_DIR)
    : resolve(runtimeEnvironment.configDirectory, 'capabilities'),
  skillsDir: process.env.SKILLS_DIR
    ? resolve(process.env.SKILLS_DIR)
    : resolve(runtimeEnvironment.configDirectory, 'capabilities/skills'),
  mcpDir: process.env.MCP_DIR
    ? resolve(process.env.MCP_DIR)
    : resolve(runtimeEnvironment.configDirectory, 'capabilities/mcp'),
  mcpServersJson: process.env.MCP_SERVERS_JSON || '',
  mcpToolTimeoutMs: numberSetting(
    process.env.MCP_TOOL_TIMEOUT_MS,
    8000,
    { min: 1000 },
  ),
  webSearchProvider: String(process.env.WEB_SEARCH_PROVIDER || 'so360').trim().toLowerCase(),
  weatherProvider: String(process.env.WEATHER_PROVIDER || 'open-meteo').trim().toLowerCase(),
  mem0: {
    apiKey: process.env.MEM0_API_KEY || '',
    host: process.env.MEM0_HOST || '',
    orgId: process.env.MEM0_ORG_ID || '',
    projectId: process.env.MEM0_PROJECT_ID || '',
  },
  openviking: {
    baseUrl: process.env.OPENVIKING_URL || 'http://127.0.0.1:1933',
    apiKey: process.env.OPENVIKING_API_KEY || '',
    account: process.env.OPENVIKING_ACCOUNT || 'default',
    user: process.env.OPENVIKING_USER || 'default',
    memoriesDir: process.env.OPENVIKING_MEMORIES_DIR
      ? resolve(process.env.OPENVIKING_MEMORIES_DIR)
      : resolve(runtimeEnvironment.configDirectory, 'memories/openviking'),
  },
  evermind: {
    mode: process.env.EVERMIND_MODE || 'cloud',
    baseUrl: process.env.EVERMIND_BASE_URL || '',
    apiKey: process.env.EVERMIND_API_KEY || process.env.EVEROS_API_KEY || '',
    userIdPrefix: process.env.EVERMIND_USER_PREFIX || 'qwa',
    memoriesDir: process.env.EVERMIND_MEMORIES_DIR
      ? resolve(process.env.EVERMIND_MEMORIES_DIR)
      : resolve(runtimeEnvironment.configDirectory, 'memories/evermind'),
  },
  reminderSchedulerEnabled: String(
    process.env.QWEN_AUDIO_AGENT_REMINDER_SCHEDULER || 'true'
  ).toLowerCase() === 'true',
  reminderMaxPerOwner: numberSetting(
    process.env.QWEN_AUDIO_AGENT_REMINDER_MAX_PER_OWNER,
    50,
    { min: 1, max: 500 },
  ),
  scheduledTaskTimeoutMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_SCHEDULED_TASK_TIMEOUT_MS,
    1_800_000,
    { min: 60_000 },
  ),
  offlineNotificationDelayMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_OFFLINE_NOTIFICATION_DELAY_MS,
    5_000,
    { min: 1_000, max: 120_000 },
  ),
  reminderStaggerMs: numberSetting(
    process.env.QWEN_AUDIO_AGENT_REMINDER_STAGGER_MS,
    30_000,
    { min: 0, max: 300_000 },
  ),
  // The sleep timeout mirrors the desktop auto-hide timeout: the orb hides
  // and the gateway enters sleep mode at the same threshold. The legacy
  // QWEN_AUDIO_SLEEP_TIMEOUT_SECONDS is ignored to avoid divergence.
  sleepTimeoutMs: numberSetting(
    process.env.QWEN_AUDIO_DESKTOP_AUTO_HIDE_SECONDS,
    0,
    { min: 0, max: 86_400 },
  ) * 1000,
  wakeWordEnabled: String(
    process.env.QWEN_AUDIO_WAKE_WORD_ENABLED || '',
  ).toLowerCase() === 'true',
  wakeWord: '你好千问',
  wakeWordModelDirectory: process.env.QWEN_AUDIO_WAKE_WORD_MODEL_DIR
    ? resolve(process.env.QWEN_AUDIO_WAKE_WORD_MODEL_DIR)
    : resolve(runtimeEnvironment.configDirectory, 'models/wake-word'),
}

export function realtimeUrl(baseUrl, model) {
  const separator = baseUrl.includes('?') ? '&' : '?'
  return `${baseUrl}${separator}model=${encodeURIComponent(model)}`
}
