import { studioTtsConfig } from '../voice/studio/tts-config.mjs'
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
  else if (['faster-whisper', 'firered', 'hojo', 'r2t2'].includes(stt.provider)) {
    const location = endpointLocation(stt.url)
    asr = item('asr', '当前语音识别', location ? 'configured' : 'missing', location ? '识别服务地址已配置；未连接服务、加载模型或下载权重。' : '识别服务地址缺失或无效。', { provider: stt.provider, location: location || 'unknown' })
  } else asr = item('asr', '当前语音识别', 'unverified', '当前识别适配器未纳入此检查，不能据此判断可用。', { provider: stt.provider || 'none', location: 'unknown' })
  let synthesis
  if (['dashscope', 'fish', 'minimax', 'listenhub'].includes(tts.provider)) synthesis = item('tts', '当前语音合成', tts.apiKey && tts.voice ? 'configured' : 'missing', tts.apiKey && tts.voice ? '云端音色与密钥已配置；未生成音频，尚未验证服务。' : '云端合成缺少密钥或音色。', { provider: tts.provider, location: 'cloud' })
  else if (['voicebox', 'firered', 'breeze'].includes(tts.provider)) {
    const url = tts[{ voicebox: 'voiceboxBaseUrl', firered: 'fireRedBaseUrl', breeze: 'breezeBaseUrl' }[tts.provider]]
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
export async function studioReadiness({ config = {}, env = process.env, run = execute, platform = process.platform, checkSinging = singingCapabilities } = {}) {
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
    if (!tts.model) {
      speech[1] = item('tts', '当前语音合成', 'missing', 'OmniVoice 未配置模型名称；不会下载或加载模型权重。', { provider: 'omnivoice', location: 'local' })
    } else {
      try {
        await run(binary, ['--help'], { timeout: 3000, maxBuffer: 65536 })
        speech[1] = item('tts', '当前语音合成', 'ready', 'OmniVoice CLI 检查通过；模型权重未加载，首次生成前仍需完成本地 Worker 烟测。', { provider: 'omnivoice', location: 'local' })
      } catch (error) {
        const status = error?.code === 'ENOENT' ? 'missing' : 'unverified'
        const detail = status === 'missing'
          ? `未找到 OmniVoice CLI（${binary}），不会自动下载大模型。`
          : 'OmniVoice CLI 无法完成预检，可能需要检查 Python 环境或执行权限。'
        speech[1] = item('tts', '当前语音合成', status, detail, { provider: 'omnivoice', location: 'local' })
      }
    }
  }
  const studio = studioTtsConfig(config)
  speech.push(item('studio-tts', '故事与有声读物合成', studio.apiKey ? 'configured' : 'missing', studio.apiKey ? '通义语音凭据已配置；与对话音色服务独立，尚未验证账户、音色权限及实际合成。' : '故事与长文合成目前需要通义语音密钥及可用音色，其他对话语音服务的密钥不能替代。', { provider: 'dashscope', location: 'cloud' }))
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
export function registerStudioReadinessRoutes(app, options) {
  app.get('/api/studio/readiness', async (_req, res, next) => {
    try { res.json(await studioReadiness(options)) } catch (error) { next(error) }
  })
}
