import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { normalizeTranscriptionSegment } from './media-transcription.mjs'

const execute = promisify(execFile)
const commandPath = () => process.env.LINGORA_AUTOSUBS_PATH || 'autosubs'
export async function inspectAutoSubs({ command = commandPath(), run = execute } = {}) {
  try {
    const { stdout } = await run(command, ['--version'], { timeout: 10000, maxBuffer: 65536 })
    return { id: 'autosubs', installed: true, status: 'model_unverified', version: stdout.trim().slice(0, 200), modelStatus: 'unverified', message: '程序可用；模型缓存尚未核验。首次使用可能自动下载模型。' }
  } catch (error) {
    return { id: 'autosubs', installed: false, status: error.code === 'ENOENT' ? 'not_installed' : 'unavailable', modelStatus: 'unverified', message: error.code === 'ENOENT' ? '未找到 AutoSubs CLI，请安装程序并启用命令行入口。' : 'AutoSubs CLI 无法启动，请检查程序路径与版本。' }
  }
}

export function createAutoSubsTranscriptionAdapter({ command = commandPath(), run = execute } = {}) {
  return {
    async transcribeAligned({ audioRef, language = 'auto', model = 'small', diarize = false, allowModelDownload = false, signal } = {}) {
      if (allowModelDownload !== true) throw new Error('AutoSubs 首次运行可能自动下载模型，请先明确允许模型下载。')
      if (!audioRef || typeof audioRef !== 'string') throw new Error('缺少转录音频文件。')
      if (!/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(model)) throw new Error('AutoSubs 模型标识无效。')
      if (!/^[a-zA-Z-]{2,20}$/.test(language)) throw new Error('识别语言无效。')
      signal?.throwIfAborted()
      const args = [audioRef, '--model', model, '--format', 'json']
      if (language !== 'auto') args.push('--lang', language === 'zh-CN' ? 'zh' : language)
      if (diarize === true) args.push('--diarize')
      let stdout
      try {
        ;({ stdout } = await run(command, args, { signal, timeout: 30 * 60 * 1000, maxBuffer: 32 * 1024 * 1024, killSignal: 'SIGTERM' }))
      } catch (error) {
        if (signal?.aborted || error.name === 'AbortError') throw new DOMException('转录已取消', 'AbortError')
        if (error.code === 'ENOENT') throw new Error('未找到 AutoSubs CLI，请先安装并启用命令行入口。')
        throw new Error(`AutoSubs 转录失败：${String(error.stderr || error.message).slice(-1200)}`)
      }
      signal?.throwIfAborted()
      let data
      try { data = JSON.parse(stdout) } catch { throw new Error('AutoSubs 返回的字幕 JSON 无效。') }
      const segments = (data.segments || []).map((segment, index) => ({
        ...normalizeTranscriptionSegment(segment, index),
        ...(Array.isArray(segment.words) ? { words: segment.words } : {}),
      }))
      if (!segments.length) throw new Error('AutoSubs 未识别到带时间戳的文字。')
      if (segments.some((segment, index) => segment.startMs < 0 || (index > 0 && segment.startMs < segments[index - 1].startMs))) throw new Error('AutoSubs 返回的字幕时间顺序无效。')
      return { artifactId: 'transcript_aligned', kind: 'speech.transcript.aligned', provider: 'autosubs', language: data.language || language, segments, speakers: data.speakers || [] }
    },
  }
}
