/** Desktop first-run diagnostics and explicitly user-supplied cloud configuration. */
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, statfsSync, accessSync, constants } from 'node:fs'
import { dirname, resolve, isAbsolute, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { arch, cpus, release, totalmem } from 'node:os'
import { userConfigDirectory, userDataDirectory, loadRuntimeEnvironment } from '../shared/runtime-environment.mjs'
import { isAllowedAgentProtocol } from '../shared/backend/roster.mjs'
import { SERVICE_CREDENTIAL_KEYS, validateServiceCredential } from '../shared/service-credentials.mjs'
import { parseEnv } from 'node:util'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fields = SERVICE_CREDENTIAL_KEYS
const regionFields = ['SINGING_MINIMAX_REGION', 'SINGING_MUREKA_REGION']
const directoryFields = ['SINGING_YUE_MODEL', 'SINGING_YUE_VAE']
const mediaFields = [...regionFields, ...directoryFields, 'SINGING_YUE_PYTHON', 'SINGING_ACE_URL', 'SINGING_SEED_PYTHON', 'SINGING_SEED_SCRIPT', 'SINGING_SEED_CHECKPOINT', 'SINGING_SEED_CONFIG', 'LINGORA_AUTOSUBS_PATH']
const agentFields = ['AGENT_PROTOCOL', 'CLAUDE_WORKSPACE', 'CODEX_WORKSPACE', 'QWEN_AUDIO_AGENT_BACKEND_MODEL']
export function desktopConfigPath(env = process.env) {
  return resolve(userDataDirectory(env), 'config.env')
}
function readConfig(path) {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {}
}
function executable(name) {
  const bundled = resolve(root, process.platform === 'win32' ? `${name}.exe` : name)
  return existsSync(bundled) ? bundled : name
}
function works(binary, args) {
  const result = spawnSync(binary, args, { encoding: 'utf8', timeout: 20000 })
  return result.status === 0
}
export function updateCloudConfig(path, input) {
  return updateDesktopConfig(path, input, fields)
}
export function updateDesktopConfig(path, input, allowed = [...fields, ...agentFields, ...mediaFields]) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('配置格式无效')
  const values = Object.fromEntries(allowed.filter(key => typeof input[key] === 'string' && (input[key].trim() || ((agentFields.includes(key) && key !== 'AGENT_PROTOCOL') || mediaFields.includes(key)))).map(key => {
    const value = input[key].trim()
    if (/[\r\n\0]/.test(value) || value.length > 4096) throw new Error('密钥格式无效')
    if (SERVICE_CREDENTIAL_KEYS.includes(key)) validateServiceCredential(key, value)
    if (key === 'SINGING_ACE_URL' && value) {
      const url = new URL(value)
      if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash) throw new Error('歌曲服务必须是本机 HTTP 地址')
    }
    if (value && regionFields.includes(key) && !['global', 'china'].includes(value)) throw new Error('请选择国际站或国内站')
    if (value && mediaFields.includes(key) && !regionFields.includes(key) && key !== 'SINGING_ACE_URL' && (!isAbsolute(value) || !existsSync(value) || !(directoryFields.includes(key) ? statSync(value).isDirectory() : statSync(value).isFile()))) throw new Error('请选择已存在文件的绝对路径')
    if (key === 'AGENT_PROTOCOL' && !isAllowedAgentProtocol(value)) throw new Error('不支持的 Agent 类型')
    if (value && key.endsWith('_WORKSPACE') && (!isAbsolute(value) || !existsSync(value) || !statSync(value).isDirectory())) throw new Error('工作目录必须是已存在的绝对目录')
    // dotenv quoted values are literal strings, not JSON: backslashes must not
    // be escaped, and an embedded matching quote ends the value.
    const quote = ['"', "'", '`'].find(candidate => !value.includes(candidate))
    const encoded = quote ? `${quote}${value}${quote}` : value
    if (parseEnv(`${key}=${encoded}`)[key] !== value) throw new Error('密钥格式无效')
    return [key, encoded]
  }))
  if (!Object.keys(values).length) return false
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const lines = existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/) : []
  const seen = new Set()
  const next = lines.map(line => {
    const key = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1]
    if (!Object.hasOwn(values, key)) return line
    seen.add(key)
    return `${key}=${values[key]}`
  })
  for (const [key, value] of Object.entries(values)) if (!seen.has(key)) next.push(`${key}=${value}`)
  const body = `${next.join('\n').trimEnd()}\n`
  if (existsSync(path) && readFileSync(path, 'utf8') === body) return false
  writeFileSync(path, body, { mode: 0o600 })
  return true
}
export function agentExecutable(name, env = process.env) {
  const override = env[name === 'claude' ? 'CLAUDE_CODE_EXECUTABLE' : 'CODEX_PATH']
  const candidates = override ? [override] : String(env.PATH || '').split(delimiter).filter(Boolean).map(dir => resolve(dir, name))
  const path = candidates.find(candidate => {
    try { accessSync(candidate, constants.X_OK); return statSync(candidate).isFile() } catch { return false }
  })
  return { installed: Boolean(path), path: path || null }
}
export function savedDesktopSettings(env = process.env) {
  const effective = { ...env }
  loadRuntimeEnvironment({ root, env: effective, generateSecret: false, prepareBackendRuntime: false, readOnly: true })
  const configPath = desktopConfigPath(env)
  const config = { ...effective, ...readConfig(configPath) }
  return {
    configDirectory: userConfigDirectory(env), dataDirectory: userDataDirectory(env), configPath,
    services: Object.fromEntries(fields.map(key => [key, Boolean(config[key])])),
    media: Object.fromEntries(mediaFields.map(key => [key, config[key] || ''])),
    agent: {
      protocol: config.AGENT_PROTOCOL || 'none',
      claudeWorkspace: config.CLAUDE_WORKSPACE || '', codexWorkspace: config.CODEX_WORKSPACE || '',
      model: config.QWEN_AUDIO_AGENT_BACKEND_MODEL || '',
      executables: { claude: agentExecutable('claude', config), codex: agentExecutable('codex', config) },
    },
  }
}
// Read-only probes: a missing capability is unknown, never a successful check.
export function deviceStatus(dataDirectory, {
  platform = process.platform, architecture = arch, cpuInfo = cpus,
  osRelease = release, memory = totalmem, run = spawnSync,
  stat = statSync, statfs = statfsSync,
} = {}) {
  const safely = probe => { try { return probe() } catch { return null } }
  const text = value => typeof value === 'string' && value.trim() ? value.trim() : null
  const command = (binary, args) => safely(() => {
    const result = run(binary, args, { encoding: 'utf8', timeout: 1500, maxBuffer: 16384, windowsHide: true })
    return result?.status === 0 ? text(result.stdout) : null
  })
  const positiveBytes = value => Number.isSafeInteger(value) && value > 0 ? value : null
  const osVersion = platform === 'darwin'
    ? command('/usr/bin/sw_vers', ['-productVersion'])
    : text(safely(osRelease))
  let chip = text(safely(() => cpuInfo().find(cpu => text(cpu.model))?.model))
  if (platform === 'darwin' && (!chip || /^(unknown|arm64|aarch64)$/i.test(chip))) {
    chip = command('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string']) || chip
  }
  const availableDiskBytes = safely(() => {
    if (!dataDirectory) return null
    let directory = resolve(dataDirectory)
    while (true) {
      try {
        if (stat(directory).isDirectory()) break
      } catch (error) {
        // Access errors cannot establish which volume contains the data.
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) return null
      }
      const parent = dirname(directory)
      if (parent === directory) return null
      directory = parent
    }
    const { bavail, bsize } = statfs(directory)
    const bytes = Number(bavail) * Number(bsize)
    return Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null
  })
  return {
    osVersion, architecture: text(safely(architecture)), chip,
    memoryBytes: positiveBytes(safely(memory)), availableDiskBytes,
  }
}
export function environmentStatus() {
  const settings = savedDesktopSettings()
  const say = process.platform === 'darwin' && chineseSystemSpeechReady(spawnSync('/usr/bin/say', ['-v', '?'], { encoding: 'utf8', timeout: 20000 }))
  return {
    platform: process.platform,
    node: process.version,
    runtimeReady: existsSync(resolve(root, 'server/src/index.mjs')) && existsSync(resolve(root, 'node_modules/express')),
    localSpeech: say,
    ffmpeg: works(executable('ffmpeg'), ['-version']),
    ffprobe: works(executable('ffprobe'), ['-version']),
    ytDlp: works(executable('yt-dlp'), ['--version']),
    python: works(executable(process.platform === 'win32' ? 'python.exe' : 'python3'), ['--version']),
    ...settings,
    device: deviceStatus(settings.dataDirectory),
  }
}
export function chineseSystemSpeechReady(result) {
  return result?.status === 0 && String(result.stdout || '').split('\n').some(line => /\bzh_CN\b/.test(line))
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    let saved = false
    if (process.argv[2] === 'configure') {
      const chunks = []
      for await (const chunk of process.stdin) chunks.push(chunk)
      saved = updateDesktopConfig(desktopConfigPath(), JSON.parse(Buffer.concat(chunks).toString('utf8')))
    }
    process.stdout.write(JSON.stringify({ ...environmentStatus(), saved, restartRequired: saved }))
  } catch {
    process.stderr.write('无法读取或保存环境配置，请检查配置目录权限和输入格式。\n')
    process.exitCode = 1
  }
}
