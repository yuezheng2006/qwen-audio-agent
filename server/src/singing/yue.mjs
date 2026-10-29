import { inspectYue } from './yue-preflight.mjs'
import { access, stat, readFile, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve, isAbsolute } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const execute = promisify(execFile)
let active = false
export async function yueConfigured(config) {
  try {
    for (const key of ['yuePython', 'yueModel', 'yueVae']) if (!config[key] || !isAbsolute(config[key])) return false
    await access(config.yuePython, constants.X_OK)
    for (const file of ['config.json', 'ar-8bit.safetensors', 'nar-bf16.safetensors', 'qwen.tiktoken']) await access(resolve(config.yueModel, file))
    await access(resolve(config.yueVae, 'config.json'))
    return true
  } catch { return false }
}
export async function generateYue(config, input, { signal, directory, run = execute, preflight = inspectYue } = {}) {
  signal?.throwIfAborted()
  if (active) throw new Error('YuE2 正在生成另一首歌，请稍后重试。')
  if (input.instrumental) throw new Error('YuE2 当前接口不保证纯音乐，请使用歌词模式。')
  active = true
  try {
    if (!await yueConfigured(config)) throw new Error('YuE2 本地环境或权重不完整，请检查连接设置。')
    const readiness = await preflight(config, { signal })
    if (!readiness.ready) throw new Error('启动前检测未通过：' + readiness.checks.filter(item => item.status !== 'pass').map(item => `${item.label}：${item.detail}`).join('；'))
    const request = resolve(directory, 'yue-request.json')
    const output = resolve(directory, 'yue-result')
    await writeFile(request, JSON.stringify({ id: 'song', style: input.prompt, lyrics: input.lyrics, cot: 'off', seed: 831001, generation_config: { ode_steps: 32 } }), { mode: 0o600 })
    const env = { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1', MLX_ENABLE_TF32: '0' }
    try {
      await run(config.yuePython, ['-m', 'lyra.cli', 'generate', request, '--model', config.yueModel, '--vae', config.yueVae, '--precision', '8bit', '--offline', '--require-ac', '--memory-budget-gib', '16', '--output', output], { signal, timeout: 18 * 60 * 1000, maxBuffer: 4 * 1024 * 1024, env })
    } catch (error) {
      if (signal?.aborted) throw signal.reason
      await writeFile(resolve(directory, 'yue-error.log'), String(error.stderr || error.message).slice(-16000), { mode: 0o600 })
      throw new Error('YuE2 生成未完成，请检查接电、内存及本地运行环境；诊断日志已保留。')
    }
    const result = JSON.parse(await readFile(resolve(output, 'result.json'), 'utf8'))
    if (!result.truncated || result.truncated.abc !== false || result.truncated.semantic !== false) throw new Error('YuE2 输出被截短，已保留原始产物，未标记为完整歌曲。')
    const wav = resolve(directory, 'yue.wav')
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', resolve(output, 'audio.flac'), '-c:a', 'pcm_s16le', wav], { signal, timeout: 30000, maxBuffer: 128000 })
    if ((await stat(wav)).size > 128 * 1024 * 1024) throw new Error('歌曲文件超过 128 MB')
    const bytes = await readFile(wav)
    if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error('YuE2 音频格式无效')
    return bytes
  } finally { active = false }
}
