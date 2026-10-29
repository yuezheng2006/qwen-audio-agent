import { resolve } from 'node:path'
import { isAllowedAgentProtocol } from '../../../shared/backend/roster.mjs'
import { inspectBackendSetups } from '../../../shared/backend/setup.mjs'
import {
  SERVICE_CREDENTIAL_KEYS,
  serviceCredentialFlags,
  validateServiceCredential,
} from '../../../shared/service-credentials.mjs'

// Desktop persistence is not part of the server-only distribution. Keep the
// environment API available when the optional desktop scripts are pruned.
const environmentPersistence = await import('../../../scripts/lingora-environment.mjs')
  .catch(() => null)
const updateDesktopConfig = environmentPersistence?.updateDesktopConfig
  || (() => false)

const MANAGED_PROCESS_BACKENDS = new Set(['opencode', 'openclaw'])

async function defaultResetAgent() {
  const { resetAgentClient } = await import('../backend/adapters/agent-client.mjs')
  return resetAgentClient()
}

export const ENVIRONMENT_SERVICE_KEYS = SERVICE_CREDENTIAL_KEYS

export function environmentServiceFlags(env = process.env) {
  return serviceCredentialFlags(env)
}

function sanitizeUpdates(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('配置格式无效'), { status: 400 })
  }
  const updates = {}
  for (const key of ENVIRONMENT_SERVICE_KEYS) {
    if (typeof input[key] !== 'string') continue
    const value = input[key].trim()
    if (!value) continue
    if (/[\r\n\0]/.test(value) || value.length > 4096) {
      throw Object.assign(new Error('密钥格式无效'), { status: 400 })
    }
    validateServiceCredential(key, value)
    updates[key] = value
  }
  return updates
}

export function applyEnvironmentServices(updates, { env = process.env, config } = {}) {
  for (const [key, value] of Object.entries(updates)) {
    env[key] = value
    if (!config) continue
    if (key === 'DASHSCOPE_API_KEY') config.dashscopeApiKey = value
    if (key === 'SPEECH_TO_SPEECH_REALTIME_URL') {
      config.speechToSpeechRealtimeUrl = value
      config.speechToSpeechConfigured = true
    }
    if (key === 'SPEECH_TO_SPEECH_AUTH_TOKEN') config.speechToSpeechAuthToken = value
    if (key === 'MINICPM_O_REALTIME_URL') {
      config.miniCpmORealtimeUrl = value
      config.miniCpmOConfigured = true
    }
    if (key === 'MINICPM_O_AUTH_TOKEN') config.miniCpmOAuthToken = value
  }
  return environmentServiceFlags(env)
}

export function normalizeAgentProtocol(value) {
  const protocol = String(value || '').trim().toLowerCase()
  if (!isAllowedAgentProtocol(protocol)) {
    throw Object.assign(new Error('不支持的 Agent 类型'), { status: 400 })
  }
  return protocol
}

function inspectInstalledBackends({ env = process.env } = {}) {
  return inspectBackendSetups({
    env,
    readVersion: () => '',
    readGlobalPackages: () => ({ known: false, packages: {} }),
  })
}

function scannedBackendRows(report) {
  return (report?.backends || [])
    .filter(item => item.id && item.id !== 'acp')
    .map(item => ({
      id: item.id,
      label: item.label || item.id,
      installed: item.ready === true || item.installed === true,
    }))
}

export function environmentAgentState(config, env = process.env, inspect = inspectInstalledBackends) {
  const raw = config && Object.hasOwn(config, 'agentProtocol')
    ? (config.agentProtocol || 'none')
    : (env.AGENT_PROTOCOL || 'none')
  const protocol = String(raw).trim() || 'none'
  let report = { backends: [] }
  try {
    report = (inspect || inspectInstalledBackends)({ env }) || { backends: [] }
  } catch {
    report = { backends: [] }
  }
  return {
    protocol: protocol === 'none' ? 'none' : protocol,
    backends: scannedBackendRows(report),
  }
}

export async function applyEnvironmentAgent(protocol, {
  config,
  env = process.env,
  reset = defaultResetAgent,
  inspect,
} = {}) {
  const next = normalizeAgentProtocol(protocol)
  const previous = String(config?.agentProtocol || env.AGENT_PROTOCOL || '').trim() || 'none'
  const previousId = previous === 'none' ? '' : previous
  const nextId = next === 'none' ? '' : next
  env.AGENT_PROTOCOL = next
  if (config) config.agentProtocol = nextId
  await reset()
  return {
    ...environmentAgentState(config, env, inspect),
    restartRequired: MANAGED_PROCESS_BACKENDS.has(previousId) || MANAGED_PROCESS_BACKENDS.has(nextId),
  }
}

export function registerEnvironmentRoutes(app, { config, inspectBackends } = {}) {
  app.get('/api/environment/services', (_req, res) => {
    res.json({ services: environmentServiceFlags() })
  })

  app.put('/api/environment/services', (req, res) => {
    try {
      const updates = sanitizeUpdates(req.body)
      if (!Object.keys(updates).length) {
        return res.json({ services: environmentServiceFlags(), saved: false })
      }
      const configPath = resolve(config?.dataDirectory || config?.configDirectory || process.cwd(), 'config.env')
      const saved = updateDesktopConfig(configPath, updates)
      const services = applyEnvironmentServices(updates, { config })
      res.json({ services, saved: Boolean(saved) })
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message || '无法保存密钥' })
    }
  })

  app.get('/api/environment/agent', (_req, res) => {
    res.json(environmentAgentState(config, process.env, inspectBackends))
  })

  app.put('/api/environment/agent', async (req, res) => {
    try {
      const protocol = normalizeAgentProtocol(req.body?.protocol)
      const configPath = resolve(config?.dataDirectory || config?.configDirectory || process.cwd(), 'config.env')
      const saved = updateDesktopConfig(configPath, { AGENT_PROTOCOL: protocol })
      const agent = await applyEnvironmentAgent(protocol, { config, inspect: inspectBackends })
      res.json({ ...agent, saved: Boolean(saved) })
    } catch (error) {
      res.status(error.status || 400).json({ error: error.message || '无法切换执行端' })
    }
  })
}
