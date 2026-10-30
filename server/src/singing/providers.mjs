import { inspectYue } from './yue-preflight.mjs'
import { yueConfigured } from './yue.mjs'
import { access, stat, readdir, readFile, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve, isAbsolute } from 'node:path'

export function singingConfig(env = process.env) {
  return { yuePython: env.SINGING_YUE_PYTHON || '', yueModel: env.SINGING_YUE_MODEL || '', yueVae: env.SINGING_YUE_VAE || '', writerKey: env.DASHSCOPE_API_KEY || '', minimaxKey: env.MINIMAX_API_KEY || '', minimaxRegion: env.SINGING_MINIMAX_REGION || 'global', murekaKey: env.MUREKA_API_KEY || '', murekaRegion: env.SINGING_MUREKA_REGION || 'china', aceUrl: env.SINGING_ACE_URL || '', aceKey: env.SINGING_ACE_API_KEY || '', python: env.SINGING_SEED_PYTHON || '', script: env.SINGING_SEED_SCRIPT || '', checkpoint: env.SINGING_SEED_CHECKPOINT || '', modelConfig: env.SINGING_SEED_CONFIG || '' }
}
export function localAceUrl(raw) {
  const url = new URL(raw)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('歌曲服务必须配置为本机 HTTP 地址')
  return url
}
export async function inspectAce(config, { fetchImpl = fetch } = {}) {
  const base = localAceUrl(config.aceUrl)
  const response = await fetchImpl(new URL('/v1/models', base), {
    signal: AbortSignal.timeout(3000), redirect: 'error',
    headers: config.aceKey ? { Authorization: `Bearer ${config.aceKey}` } : {},
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const payload = JSON.parse((await readBoundedResponse(response, 128 * 1024)).toString('utf8'))
  if (payload.error || (payload.code && payload.code !== 200) || !Array.isArray(payload.data?.models)) throw new Error('模型列表格式无效')
  const models = payload.data.models.filter(item => typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 160).map(item => ({ id: item.name, label: item.name, isDefault: item.is_default === true }))
  if (!models.length) throw new Error('服务尚未加载音乐模型')
  return models.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
}
export async function singingCapabilities(config) {
  let ace = false
  try { localAceUrl(config.aceUrl); ace = true } catch { /* Not configured. */ }
  let aceModels = [{ id: 'service-default', label: 'ACE-Step 1.5 · 服务默认模型（未验证）' }]
  let aceReady = false
  let aceReason = '请配置 SINGING_ACE_URL 并自行启动 ACE-Step 1.5。'
  if (ace) {
    try { aceModels = await inspectAce(config); aceReady = true; aceReason = `已连接本机服务，发现 ${aceModels.length} 个已加载模型；生成质量需试听验证。` }
    catch (error) { aceReason = `本机引擎未就绪：${error.message}。请启动服务后刷新。` }
  }
  let seed = false
  try {
    for (const path of [config.python, config.script, config.checkpoint, config.modelConfig]) {
      if (!path || !isAbsolute(path) || !(await stat(path)).isFile()) throw new Error('missing')
    }
    await access(config.python, constants.X_OK)
    seed = true
  } catch { /* Optional local installation. */ }
  const yue = await yueConfigured(config)
  const yuePreflight = await inspectYue(config)
  return { writer: { configured: Boolean(config.writerKey), model: 'qwen-plus', label: '通义千问 · Qwen Plus' }, providers: [
    { id: 'minimax-music', models: [{ id: 'music-3.0', label: 'MiniMax Music 3.0' }], mode: 'generate', location: 'cloud', configured: Boolean(config.minimaxKey) && ['global', 'china'].includes(config.minimaxRegion || 'global'), available: false, reason: '在线 music-3.0；需既有付费音乐 API 权限，密钥配置不代表账户已获准使用。' },
    { id: 'mureka', models: [{ id: 'auto', label: 'Mureka · 自动选择' }], mode: 'generate', location: 'cloud', configured: Boolean(config.murekaKey) && ['global', 'china'].includes(config.murekaRegion || 'china'), available: false, reason: '在线 Mureka；按生成首数计费，提交前需确认。账户额度尚未验证。' },
    { id: 'ace-step', models: aceModels, mode: 'generate', location: 'local', configured: ace, available: aceReady, reason: aceReason },
    { id: 'yue-mlx', models: [{ id: 'yue2-8bit', label: 'YuE2 · MLX 8bit · 32 步' }], mode: 'generate', location: 'local', configured: yue, available: yuePreflight.ready, preflight: yuePreflight, reason: yuePreflight.ready ? '启动前检测通过；整曲稳定性与音质仍需生成验证。模型仅限非商业用途。' : '当前未通过启动前检测，请查看下方检测结果。' },
    { id: 'seed-vc', mode: 'convert', configured: seed, available: false, reason: seed ? '本机程序与模型文件已找到；提交时验证运行，禁止自动下载。' : '请配置 Seed-VC 的 Python、inference.py、checkpoint 和 config 绝对路径。' },
  ] }
}
const delay = (ms, signal) => new Promise((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(signal.reason || new Error('cancelled')) }
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, ms)
  signal.addEventListener('abort', stop, { once: true })
  if (signal.aborted) stop()
})
export async function readBoundedResponse(response, maxBytes = 128 * 1024 * 1024) {
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw new Error('引擎响应超过允许大小')
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('引擎响应为空')
  const chunks = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) { await reader.cancel(); throw new Error('引擎响应超过允许大小') }
      chunks.push(Buffer.from(value))
    }
  } finally { reader.releaseLock() }
  return Buffer.concat(chunks, size)
}
export async function generateSong(config, input, { signal, fetchImpl = fetch, pollMs = 1000 } = {}) {
  const base = localAceUrl(config.aceUrl)
  const request = async (path, body) => {
    const response = await fetchImpl(new URL(path, base), { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(config.aceKey ? { Authorization: `Bearer ${config.aceKey}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal, redirect: 'error' })
    if (!response.ok) throw new Error(`ACE-Step 请求失败（${response.status}）`)
    const value = JSON.parse((await readBoundedResponse(response, 2 * 1024 * 1024)).toString('utf8'))
    if (value.error || (value.code && value.code !== 200)) throw new Error('ACE-Step 拒绝了生成请求')
    return value.data
  }
  const released = await request('/release_task', { ...(input.model && input.model !== 'service-default' ? { model: input.model } : {}), prompt: input.prompt, lyrics: input.instrumental ? '[Instrumental]' : input.lyrics, instrumental: Boolean(input.instrumental), audio_duration: input.duration, batch_size: 1, audio_format: 'wav', thinking: false })
  if (!released?.task_id) throw new Error('ACE-Step 未返回任务编号')
  for (;;) {
    signal.throwIfAborted()
    const results = await request('/query_result', { task_id_list: [released.task_id] })
    if (!Array.isArray(results)) throw new Error('ACE-Step 返回了无效的任务状态')
    const result = results.find(item => item.task_id === released.task_id)
    if (result?.status === 2) throw new Error('ACE-Step 歌曲生成失败，请检查本机服务日志')
    if (result?.status === 1) {
      const files = typeof result.result === 'string' ? JSON.parse(result.result) : result.result
      const url = new URL(files?.[0]?.file, base)
      if (url.origin !== base.origin || url.pathname !== '/v1/audio' || !url.searchParams.get('path') || url.username || url.password || url.hash) throw new Error('ACE-Step 返回了不安全的音频地址')
      const response = await fetchImpl(url, { signal, redirect: 'error', headers: config.aceKey ? { Authorization: `Bearer ${config.aceKey}` } : {} })
      if (!response.ok) throw new Error('无法下载 ACE-Step 结果')
      const bytes = await readBoundedResponse(response)
      return validateWav(bytes)
    }
    await delay(pollMs, signal)
  }
}
export function validateWav(bytes) {
  if (!bytes.length || bytes.length > 128 * 1024 * 1024 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') throw new Error('引擎未返回有效 WAV 音频')
  return bytes
}
export async function convertSong(config, input, { signal, directory } = {}) {
  const args = [config.script, '--source', input.source, '--target', input.reference, '--output', directory, '--checkpoint', config.checkpoint, '--config', config.modelConfig, '--f0-condition', 'True', '--auto-f0-adjust', 'False', '--semi-tone-shift', String(input.semitone_shift), '--diffusion-steps', '30', '--length-adjust', '1.0', '--inference-cfg-rate', '0.7']
  await new Promise((resolvePromise, reject) => {
    const child = spawn(config.python, args, { cwd: resolve(config.script, '..'), shell: false, detached: process.platform !== 'win32', stdio: ['ignore', 'ignore', 'ignore'], env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
    let killTimer
    const kill = signalName => {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, signalName)
        else child.kill(signalName)
      } catch { /* The dedicated child process group has already exited. */ }
    }
    const cancel = () => { kill('SIGTERM'); killTimer = setTimeout(() => kill('SIGKILL'), 1500); killTimer.unref?.() }
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
    child.on('error', reject)
    child.on('close', code => { if (signal.aborted) kill('SIGKILL'); clearTimeout(killTimer); signal.removeEventListener('abort', cancel); if (signal.aborted) reject(signal.reason); else if (code !== 0) reject(new Error('Seed-VC 运行失败，请检查本机模型依赖与离线缓存')); else resolvePromise() })
  })
  signal.throwIfAborted()
  const files = (await readdir(directory)).filter(file => file.endsWith('.wav'))
  if (files.length !== 1) throw new Error('Seed-VC 未生成唯一 WAV 结果')
  const output = resolve(await realpath(directory), files[0])
  if (await realpath(output) !== output || (await stat(output)).size > 128 * 1024 * 1024) throw new Error('Seed-VC 输出文件不安全或过大')
  return validateWav(await readFile(output))
}


export function onlineSongOrigin(provider, region = 'global') {
  if (!['global', 'china'].includes(region)) throw new Error('不支持的歌曲服务区域')
  if (provider === 'minimax-music') return region === 'china' ? 'https://api.minimax.cn' : 'https://api.minimax.io'
  if (provider === 'mureka') return region === 'china' ? 'https://api.mureka.cn' : 'https://api.mureka.ai'
  throw new Error('未知在线歌曲服务')
}
function mp3(bytes) {
  if (!bytes.length || !(bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224))) throw new Error('在线服务未返回有效 MP3 音频')
  return { bytes, mime: 'audio/mpeg', ext: 'mp3' }
}
async function cloudJson(fetchImpl, url, key, signal, body, maxBytes = 2 * 1024 * 1024) {
  signal.throwIfAborted()
  const response = await fetchImpl(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal, redirect: 'error' })
  if (!response.ok) {
    let detail = ''
    try {
      const payload = JSON.parse((await readBoundedResponse(response, 64 * 1024)).toString('utf8'))
      if (payload?.base_resp?.status_code === 2153) detail = '（MiniMax 音乐 API 已停止向新账号开放，仅既有付费音乐账户可用）'
      else if (response.status === 429 && /quota|billing/i.test(String(payload?.error?.message || ''))) detail = '（Mureka API 平台余额不足；mureka.cn 官网金币与 platform.mureka.cn API 额度不互通，需在 API 开放平台单独充值）'
    } catch { /* keep generic HTTP status */ }
    throw new Error(`在线歌曲请求失败（HTTP ${response.status}）${detail}，请检查区域、额度与账户权限；未自动重试。`)
  }
  const result = JSON.parse((await readBoundedResponse(response, maxBytes)).toString('utf8'))
  if (!result || typeof result !== 'object' || result.error) throw new Error('在线服务返回错误；未自动重试付费请求。')
  return result
}
export async function generateMinimaxSong(config, input, { signal, fetchImpl = fetch } = {}) {
  const origin = onlineSongOrigin('minimax-music', config.minimaxRegion)
  const result = await cloudJson(fetchImpl, `${origin}/v1/music_generation`, config.minimaxKey, signal, { model: 'music-3.0', prompt: input.prompt, lyrics: input.lyrics, stream: false, output_format: 'hex', audio_setting: { sample_rate: 44100, bitrate: 256000, format: 'mp3' } }, 128 * 1024 * 1024)
  if (result.base_resp?.status_code !== 0 || result.data?.status !== 2) throw new Error('MiniMax 未完成歌曲生成，请检查音乐 API 权限与额度；未自动重试。')
  const hex = result.data?.audio
  if (typeof hex !== 'string' || !hex.length || hex.length % 2 || !/^[a-f0-9]+$/i.test(hex)) throw new Error('MiniMax 返回了无效音频编码')
  return [mp3(Buffer.from(hex, 'hex'))]
}
export function murekaAudioUrl(raw) {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !['cdn.mureka.ai', 'cdn.mureka.cn'].includes(url.hostname)) throw new Error('Mureka 返回了未经允许的音频地址')
  return url
}
export async function generateMurekaSong(config, input, { signal, fetchImpl = fetch, pollMs = 1500 } = {}) {
  const origin = onlineSongOrigin('mureka', config.murekaRegion || 'china')
  let task = await cloudJson(fetchImpl, `${origin}/v1/song/generate`, config.murekaKey, signal, { model: 'auto', lyrics: input.lyrics, prompt: input.prompt, n: input.n || 1, stream: false })
  if (!task?.id) throw new Error('Mureka 未返回任务编号；未自动重试提交。')
  const taskId = task.id
  for (;;) {
    signal.throwIfAborted()
    if (task.id !== taskId) throw new Error('Mureka 返回任务编号不匹配，已停止处理。')
    if (['failed', 'timeouted', 'cancelled'].includes(task.status)) throw new Error('Mureka 任务失败或取消；请检查服务控制台，未自动重新生成。')
    if (task.status === 'succeeded') {
      if (!Array.isArray(task.choices) || !task.choices.length || task.choices.length > 3) throw new Error('Mureka 返回的歌曲列表无效')
      const outputs = []
      for (const choice of task.choices) {
        const response = await fetchImpl(murekaAudioUrl(choice.url), { signal, redirect: 'error' })
        if (!response.ok) throw new Error('Mureka 音频下载失败；未重新提交歌曲任务。')
        outputs.push({ ...mp3(await readBoundedResponse(response, 64 * 1024 * 1024)), title: `歌曲 ${outputs.length + 1}` })
      }
      return outputs
    }
    if (!['preparing', 'queued', 'running', 'streaming'].includes(task.status)) throw new Error('Mureka 返回了未知任务状态')
    await delay(pollMs, signal)
    task = await cloudJson(fetchImpl, `${origin}/v1/song/query/${encodeURIComponent(taskId)}`, config.murekaKey, signal)
  }
}
