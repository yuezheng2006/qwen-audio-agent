import { studioTtsConfig, studioEngineFor } from '../voice/studio/tts-config.mjs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { singingConfig, singingCapabilities } from '../singing/providers.mjs'
const execute = promisify(execFile)
const item = (id, label, status, detail, extra = {}) => ({ id, label, status, detail, settings: 'environment', ...extra })
function endpointLocation(raw) {
  try {
    const url = new URL(raw)
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return null
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ? 'local' : 'remote'
  } catch { return null }
}
export function speechReadiness(config = {}) {
  const stt = config.cascade?.stt || {}
  const tts = config.cascade?.tts || {}
  let asr
  if (stt.provider === 'dashscope') asr = item('asr', '当前语音识别', stt.apiKey && stt.model ? 'configured' : 'missing', stt.apiKey && stt.model ? '云端识别参数已配置；未发送音频，尚未验证账号和模型。' : '云端识别缺少密钥或模型配置。', { provider: stt.provider, location: 'cloud' })
  else if (['faster-whisper', 'firered', 'hojo', 'ming', 'r2t2'].includes(stt.provider)) {
    const location = endpointLocation(stt.url)
    asr = item('asr', '当前语音识别', location ? 'configured' : 'missing', location ? '识别服务地址已配置；未连接服务、加载模型或下载权重。' : '识别服务地址缺失或无效。', { provider: stt.provider, location: location || 'unknown' })
  } else asr = item('asr', '当前语音识别', 'unverified', '当前识别适配器未纳入此检查，不能据此判断可用。', { provider: stt.provider || 'none', location: 'unknown' })
  let synthesis
  if (['dashscope', 'fish', 'minimax', 'listenhub', 'gemini'].includes(tts.provider)) synthesis = item('tts', '当前语音合成', tts.apiKey && tts.voice ? 'configured' : 'missing', tts.apiKey && tts.voice ? '云端音色与密钥已配置；未生成音频，尚未验证服务。' : '云端合成缺少密钥或音色。', { provider: tts.provider, location: 'cloud' })
  else if (['voicebox', 'firered', 'breeze', 'ming'].includes(tts.provider)) {
    const url = tts[{ voicebox: 'voiceboxBaseUrl', firered: 'fireRedBaseUrl', breeze: 'breezeBaseUrl', ming: 'mingBaseUrl' }[tts.provider]]
    const location = endpointLocation(url)
    synthesis = item('tts', '当前语音合成', location ? 'configured' : 'missing', location ? '合成服务地址已配置；音色、模型与运行环境尚未验证。' : '合成服务地址缺失或无效。', { provider: tts.provider, location: location || 'unknown' })
  } else if (tts.provider === 'omnivoice') {
    const configured = Boolean(tts.model || process.env.OMNIVOICE_MODEL)
    synthesis = item('tts', '当前语音合成', configured ? 'configured' : 'missing', configured
      ? 'OmniVoice 本地 Worker 参数已配置；尚未检查 CLI、模型权重或生成音频。'
      : 'OmniVoice 需要配置模型名称，并准备本地 omnivoice-infer Worker。', { provider: tts.provider, location: 'local' })
  } else synthesis = item('tts', '当前语音合成', 'unverified', '当前合成适配器尚未验证。', { provider: tts.provider || 'none', location: 'unknown' })
  return [asr, synthesis]
}
// Use the same provider resolver as synthesis; never start a worker or download here.
export async function studioProfileReadiness({ config = {}, profiles = [], checkLocalModel } = {}) {
  const tts = studioTtsConfig(config)
  const checks = await Promise.all(profiles.map(async profile => {
    const provider = profile.provider || 'dashscope'
    const base = { id: profile.id, label: profile.label || profile.name || '未命名音色', provider, location: provider === 'local-audiocpp' ? 'local' : 'cloud' }
    const result = (status, detail) => ({ ...base, status, detail })
    if (!['ready', 'confirmed'].includes(profile.status)) return result('missing', '音色尚未准备完成，请先在音色库完成创建或确认。')
    const engine = studioEngineFor(profile, tts)
    if (engine.error) return result(engine.error.code === 'studio_provider_unsupported' ? 'unverified' : 'missing', engine.error.message)
    if (provider !== 'local-audiocpp') {
      if (!(profile.remote_voice_id || profile.remoteId)) return result('missing', '音色缺少服务端 ID，请重新确认或导入音色。')
      return result('configured', '此音色对应的云端密钥已配置；账户、额度及实际合成尚未验证。')
    }
    if (!engine.model) return result('missing', '本地音色未关联模型，请在音色库选择模型。')
    if (!checkLocalModel) return result('unverified', '本地合成接口已配置；模型安装状态及运行时尚未验证，无需云端密钥。')
    try {
      const check = await checkLocalModel(engine.model)
      if (check?.status && ['configured', 'missing', 'unverified'].includes(check.status)) return result(check.status, check.detail)
      return result('configured', '关联的本地模型文件可用，无需云端密钥；运行时兼容性、参考音频及实际合成尚未验证。')
    } catch (error) {
      return ['model_not_installed', 'model_not_found'].includes(error.code)
        ? result('missing', '关联的本地模型未安装或已损坏，请到本地模型中安装或修复。')
        : result('unverified', '无法读取本地模型状态，请重试；未启动推理或自动下载。')
    }
  }))
  const configured = checks.filter(check => check.status === 'configured').length
  return item('studio-tts', '故事与有声读物合成', configured ? 'configured' : checks.length && checks.every(check => check.status === 'missing') ? 'missing' : 'unverified',
    configured ? `${configured} 个音色已配置，按各自的引擎检查；实际合成仍需验证。`
      : checks.length ? '尚无配置完整的音色，请查看下方各音色的检查结果。'
        : '请先在音色库添加音色。支持本地 audio.cpp、通义、ListenHub 和 Gemini；本地合成无需云端密钥。',
    { profiles: checks, location: 'mixed' })
}
export async function studioReadiness({ config = {}, env = process.env, run = execute, platform = process.platform, checkSinging = singingCapabilities, profiles = [], checkLocalModel } = {}) {
  const binaries = await Promise.all(['ffmpeg', 'ffprobe'].map(async command => {
    try {
      const { stdout } = await run(command, ['-version'], { timeout: 3000, maxBuffer: 65536 })
      const valid = String(stdout).toLowerCase().includes(`${command} version`)
      return item(command, command === 'ffmpeg' ? '音视频处理程序' : '媒体信息检查程序', valid ? 'ready' : 'unverified', valid ? '程序版本检查通过；不代表模型或具体媒体处理已验证。' : '程序返回内容不符合预期，请检查安装。', { location: 'local' })
    } catch (error) { return item(command, command === 'ffmpeg' ? '音视频处理程序' : '媒体信息检查程序', error.code === 'ENOENT' ? 'missing' : 'unverified', error.code === 'ENOENT' ? '未找到程序，请检查桌面运行包或本机 PATH。' : '程序无法完成版本检查，可能未安装完整或启动超时。', { location: 'local' }) }
  }))
  const speech = speechReadiness(config)
  if (config.cascade?.tts?.provider === 'omnivoice') {
    const tts = config.cascade.tts
    const binary = env.OMNIVOICE_BIN || 'omnivoice-infer'
    if (!(tts.model || env.OMNIVOICE_MODEL)) {
      speech[1] = item('tts', '当前语音合成', 'missing', 'OmniVoice 未配置模型名称；不会下载或加载模型权重。', { provider: 'omnivoice', location: 'local' })
    } else {
      try {
        await run(binary, ['--help'], { timeout: 3000, maxBuffer: 65536 })
        speech[1] = item('tts', '当前语音合成', 'configured', 'OmniVoice CLI 检查通过；模型权重未加载，首次生成前仍需完成本地 Worker 烟测。', { provider: 'omnivoice', location: 'local' })
      } catch (error) {
        const status = error?.code === 'ENOENT' ? 'missing' : 'unverified'
        const detail = status === 'missing'
          ? `未找到 OmniVoice CLI（${binary}），不会自动下载大模型。`
          : 'OmniVoice CLI 无法完成预检，可能需要检查 Python 环境或执行权限。'
        speech[1] = item('tts', '当前语音合成', status, detail, { provider: 'omnivoice', location: 'local' })
      }
    }
  }
  speech.push(await studioProfileReadiness({ config, profiles, checkLocalModel }))
  if (config.cascade?.tts?.provider === 'macos-say') {
    let status = 'missing'
    let detail = '系统中文语音需要 macOS。'
    if (platform === 'darwin') {
      try {
        const { stdout } = await run('/usr/bin/say', ['-v', '?'], { timeout: 3000, maxBuffer: 65536 })
        status = /\bzh_CN\b/.test(stdout) ? 'configured' : 'missing'
        detail = status === 'configured' ? '已找到系统普通话声音；尚未生成或播放音频。' : '系统未列出普通话声音，请安装中文语音。'
      } catch { status = 'unverified'; detail = '无法读取系统声音列表，未验证播放能力。' }
    }
    speech[1] = item('tts', '当前语音合成', status, detail, { provider: 'macos-say', location: 'local' })
  }
  const singing = await checkSinging(singingConfig(env))
  return { checkedAt: new Date().toISOString(), items: [...binaries, ...speech, ...singing.providers.map(provider => {
    const cloud = provider.location === 'cloud' || ['minimax-music', 'mureka'].includes(provider.id)
    const labels = { 'minimax-music': 'MiniMax 在线歌曲', mureka: 'Mureka 在线歌曲', 'ace-step': 'ACE-Step 本地歌曲（可选）', 'seed-vc': 'Seed-VC 歌声转换（可选）' }
    let detail = cloud ? provider.configured ? '在线歌曲密钥已配置；未请求生成，账号、额度和模型尚未验证。' : '在线歌曲密钥或区域尚未正确配置；不需要安装本地歌曲模型。' : provider.reason
    if (provider.id === 'minimax-music') detail += ' MiniMax 国际站对新用户有音乐 API 权限限制，请核对账号。'
    return item(provider.id, labels[provider.id] || provider.label || '歌曲服务', provider.configured ? 'configured' : 'missing', detail, { location: cloud ? 'cloud' : (provider.location || 'local'), provider: provider.id, optional: true })
  })] }
}
export function registerStudioReadinessRoutes(app, { getProfiles = () => [], ...options } = {}) {
  app.get('/api/studio/readiness', async (req, res, next) => {
    try { res.json(await studioReadiness({ ...options, profiles: await getProfiles(req.identity?.ownerId) })) } catch (error) { next(error) }
  })
}
