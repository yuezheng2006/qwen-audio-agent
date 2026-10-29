import { access, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveRuntimePaths } from '../../../shared/runtime-paths.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const manifest = JSON.parse(await readFile(join(root, 'config/omni-asr-manifest.json'), 'utf8'))
export const OMNI_MODEL = 'omni-qwen3-asr-0.6b-4bit'

export function createOmniAsr({ env = process.env, spawnImpl = spawn, fetchImpl = fetch, startupMs = 60000, idleMs = 60000, platform = process.platform, arch = process.arch } = {}) {
  const paths = resolveRuntimePaths({ env })
  let current, idleTimer, closed = false
  const retiring = new Set()
  async function locate() {
    if (platform !== 'darwin' || arch !== 'arm64') return null
    const binaries = env.DICTATION_OMNI_BINARY ? [env.DICTATION_OMNI_BINARY] : [join(paths.dataDirectory, 'runtimes/sglang-omni-v1.16.0/bin/qwen3_asr_server'), join(root, 'runtimes/omni/bin/qwen3_asr_server')]
    const models = env.DICTATION_OMNI_MODEL_PATH ? [env.DICTATION_OMNI_MODEL_PATH] : [join(paths.modelDirectory, OMNI_MODEL), join(root, 'models', OMNI_MODEL)]
    let binary, model
    for (const candidate of binaries) {
      try {
        await access(candidate, constants.X_OK)
        await Promise.all(Object.keys(manifest.runtimeFiles).map(name => access(join(dirname(candidate), name))))
        binary = candidate; break
      } catch { /* incomplete runtime */ }
    }
    for (const candidate of models) {
      try { await Promise.all(Object.keys(manifest.model.files).map(name => access(join(candidate, name)))); model = candidate; break } catch { /* incomplete model */ }
    }
    return binary && model ? { binary, model } : null
  }
  function stop(state = current) {
    clearTimeout(idleTimer)
    if (!state) return Promise.all([...retiring])
    if (current === state) current = null
    state.reject?.(new Error('本地识别进程已停止'))
    if (!state.stopping) {
      state.stopping = new Promise(resolve => {
        if (state.exited) return resolve()
        const timer = setTimeout(() => state.child.kill('SIGKILL'), 2000)
        timer.unref?.()
        state.child.once('close', () => { clearTimeout(timer); resolve() })
        state.child.stdin.end('{"command":"shutdown"}\n')
      })
    }
    retiring.add(state.stopping)
    void state.stopping.then(() => retiring.delete(state.stopping))
    return state.stopping
  }
  async function start(config) {
    if (closed) throw new Error('本地识别服务已关闭')
    if (current) return current.ready
    const child = spawnImpl(config.binary, ['--model-path', config.model, '--model-name', OMNI_MODEL, '--host', '127.0.0.1', '--port', '0', '--supervised'], { stdio: ['pipe', 'pipe', 'pipe'], env })
    const state = { child, exited: false }
    current = state
    state.ready = new Promise((resolve, reject) => {
      state.reject = reject
      const timer = setTimeout(() => { reject(new Error('原生 ASR 启动超时')); void stop(state) }, startupMs)
      let buffer = ''
      child.stdin.on('error', () => {})
      child.stderr.on('data', () => {}) // Drain diagnostics without recording user speech.
      child.stdout.on('data', chunk => {
        buffer += chunk.toString()
        if (buffer.length > 65536) { reject(new Error('原生 ASR 启动响应异常')); void stop(state); return }
        let end
        while ((end = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, end); buffer = buffer.slice(end + 1)
          let event
          try { event = JSON.parse(line) } catch { continue }
          if (event.event === 'ready' && Number.isInteger(event.port) && event.port > 0 && event.port < 65536) {
            clearTimeout(timer); resolve(`http://127.0.0.1:${event.port}`)
          } else if (event.event === 'failed') { reject(new Error('原生 ASR 模型加载失败')); void stop(state) }
        }
      })
      child.once('error', () => { clearTimeout(timer); reject(new Error('无法启动原生 ASR，请检查运行环境')) })
      child.once('close', () => {
        clearTimeout(timer); state.exited = true
        if (current === state) current = null
        reject(new Error('原生 ASR 进程已退出'))
      })
    })
    return state.ready
  }
  async function transcribe({ wav, prompt = '', signal, config }) {
    clearTimeout(idleTimer)
    signal?.throwIfAborted()
    config ||= await locate()
    if (!config) throw new Error('请先安装 SGLang Omni 原生运行时和 Qwen3-ASR 模型')
    const timeout = AbortSignal.timeout(180000)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    const abort = () => { void stop() }
    combined.addEventListener('abort', abort, { once: true })
    try {
      await Promise.all([...retiring])
      combined.throwIfAborted()
      const endpoint = await start(config)
      combined.throwIfAborted()
      const form = new FormData()
      form.append('file', new Blob([await readFile(wav)], { type: 'audio/wav' }), 'speech.wav')
      form.append('language', 'Chinese')
      form.append('audio_layout', 'voxt_swift')
      form.append('max_new_tokens', '1024')
      form.append('stop_at_end_of_text', 'true')
      form.append('stop_on_token_loop', 'true')
      if (prompt) form.append('prompt', prompt)
      const response = await fetchImpl(`${endpoint}/v1/audio/transcriptions`, { method: 'POST', body: form, signal: combined })
      if (!response.ok) throw new Error(`原生 ASR 识别失败（${response.status}）`)
      const result = await response.json()
      if (typeof result.text !== 'string') throw new Error('原生 ASR 返回格式异常')
      return result.text.trim()
    } catch (error) {
      await stop()
      combined.throwIfAborted()
      throw error
    } finally {
      combined.removeEventListener('abort', abort)
      if (current) { idleTimer = setTimeout(() => void stop(), idleMs); idleTimer.unref?.() }
    }
  }
  return { locate, transcribe, close: async () => { closed = true; await stop() } }
}
