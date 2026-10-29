import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { inspectAutoSubs } from './autosubs-transcription.mjs'

const execute = promisify(execFile)
const providers = new Set(['configured', 'mlx-whisper', 'autosubs', 'faster-whisper', 'firered', 'hojo', 'ming'])

// No model downloads, audio uploads or service requests. Only local executable
// probes and configuration checks; a passed preflight is not an inference test.
export async function inspectTranscriptionReadiness({ provider = 'configured', sourceMode = 'file', allowModelDownload = false } = {}, {
  cascade = {}, orchestratorAvailable = true, env = process.env, run = execute, inspectAutoSubsImpl = inspectAutoSubs,
} = {}) {
  if (!providers.has(provider) || !['file', 'url'].includes(sourceMode)) throw new TypeError('不支持的转录选项')
  const checks = []
  const add = (id, status, message, action = '') => checks.push({ id, status, message, action })
  add('orchestrator', orchestratorAvailable ? 'passed' : 'blocked', orchestratorAvailable ? '转录服务已装配' : '当前服务未启用媒体转录', orchestratorAvailable ? '' : '检查服务配置后重新启动 Gateway')
  const probe = async (id, command, args, label) => {
    try { await run(command, args, { timeout: 5000, maxBuffer: 65536 }); add(id, 'passed', `${label} 可启动`) }
    catch { add(id, 'blocked', `${label} 不可用`, `安装或检查 ${label} 的程序路径，再重新检查`) }
  }
  await probe('ffmpeg', 'ffmpeg', ['-version'], 'FFmpeg')
  await probe('ffprobe', 'ffprobe', ['-version'], 'FFprobe')
  if (sourceMode === 'url') await probe('yt-dlp', env.YTDLP_BIN || 'yt-dlp', ['--version'], 'yt-dlp')
  if (provider === 'autosubs') {
    const result = await inspectAutoSubsImpl()
    add('engine', result.installed ? 'passed' : 'blocked', result.message, result.installed ? '' : '在设置中检查 AutoSubs 路径，或切换转录引擎')
    add('download-consent', allowModelDownload ? 'unverified' : 'blocked', 'AutoSubs 模型缓存尚未核验', allowModelDownload ? '首次运行可能下载模型，具体可用性由执行结果确认' : '当前适配器无法保证禁止隐式下载；请明确允许模型下载，或切换其他引擎')
  } else if (provider === 'mlx-whisper') {
    await probe('engine', env.MLX_WHISPER_BIN || 'mlx_whisper', ['--help'], 'mlx-whisper')
    add('model', 'unverified', '尚未核验本地模型缓存', '首次转录可能下载模型；启动成功不代表模型已加载')
  } else {
    const configured = cascade.stt?.provider
    if (!configured || (provider !== 'configured' && provider !== configured)) {
      add('engine', 'blocked', '所选引擎与当前识别服务配置不一致', '在设置中配置所选识别服务，或选择“当前配置的识别服务”')
    } else if (configured === 'dashscope' && !String(cascade.stt?.apiKey || '').trim()) {
      add('credentials', 'blocked', '当前识别服务缺少 API 密钥', '在账号与密钥中配置识别服务，再重新检查')
    } else {
      add('service', 'unverified', '识别服务配置已读取，尚未验证连接和模型', '提交后会连接当前配置的服务；在线服务可能上传音频并计费')
    }
  }
  return { provider, canSubmit: checks.every(item => item.status !== 'blocked'), checks, verifiedInference: false }
}
