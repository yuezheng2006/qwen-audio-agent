import { spawn as defaultSpawn, execFile as defaultExecFile } from 'node:child_process'
import { openSync, closeSync } from 'node:fs'
import {
  mkdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:net'
import { cpus } from 'node:os'
import { resolve } from 'node:path'

function wait(milliseconds) {
  return new Promise(resolvePromise => setTimeout(resolvePromise, milliseconds))
}

async function ephemeralPort() {
  const server = createServer()
  await new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolvePromise)
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise(resolvePromise => server.close(resolvePromise))
  if (!port) throw new Error('unable to allocate audio.cpp port')
  return port
}

function engineSignature(selection) {
  return [
    selection.runtimePath,
    selection.runtimeVersion,
    selection.backend,
    selection.modelPath,
    selection.modelRevision,
    selection.family,
    selection.task || 'tts',
  ].map(value => String(value || '')).join('|')
}

function processEnvironment(env = process.env) {
  const output = { ...env }
  for (const key of Object.keys(output)) {
    if (
      key === 'NODE_OPTIONS'
      || key === 'LD_PRELOAD'
      || key.startsWith('DYLD_')
    ) {
      delete output[key]
    }
  }
  return output
}

async function defaultKillTree(child, {
  platform = process.platform,
  execFileImpl = defaultExecFile,
  killImpl = process.kill,
  graceMs = 2000,
} = {}) {
  if (!child?.pid || child.exitCode != null || child.signalCode != null) return
  if (platform === 'win32') {
    await new Promise(resolvePromise => {
      execFileImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => resolvePromise())
    })
    return
  }
  await new Promise((resolvePromise, reject) => {
    let escalation, deadline
    const cleanup = () => {
      clearTimeout(escalation); clearTimeout(deadline)
      child.removeListener('exit', exited)
    }
    const exited = () => { cleanup(); resolvePromise() }
    const send = signal => {
      try { killImpl(-child.pid, signal) } catch { child.kill?.(signal) }
    }
    child.once('exit', exited)
    escalation = setTimeout(() => send('SIGKILL'), graceMs)
    deadline = setTimeout(() => { cleanup(); reject(new Error('本地语音进程未能退出，请重启应用。')) }, graceMs * 2)
    send('SIGTERM')
  })
}

function assertWav(buffer) {
  if (
    !Buffer.isBuffer(buffer)
    || buffer.length < 12
    || buffer.toString('ascii', 0, 4) !== 'RIFF'
    || buffer.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    const error = new Error('audio.cpp returned invalid WAV audio')
    error.code = 'local_tts_invalid_audio'
    throw error
  }
}

export class AudioCppEngineSupervisor {
  constructor({
    stateDirectory,
    spawnImpl = defaultSpawn,
    fetchImpl = globalThis.fetch,
    allocatePort = ephemeralPort,
    sleep = wait,
    killTree = defaultKillTree,
    logger = null,
    healthAttempts = 120,
    healthIntervalMs = 250,
  } = {}) {
    if (!stateDirectory) throw new TypeError('stateDirectory is required')
    this.root = resolve(stateDirectory, 'audio-cpp')
    this.spawnImpl = spawnImpl
    this.fetchImpl = fetchImpl
    this.allocatePort = allocatePort
    this.sleep = sleep
    this.killTree = killTree
    this.logger = logger
    this.healthAttempts = healthAttempts
    this.healthIntervalMs = healthIntervalMs
    this.child = null
    this.signature = ''
    this.endpoint = ''
    this.starting = null
  }

  async start(selection = {}, { signal } = {}) {
    signal?.throwIfAborted()
    // A spawned process is not reusable until its health check completes.
    while (this.starting) {
      await this.starting.catch(() => {})
      signal?.throwIfAborted()
    }
    const signature = engineSignature(selection)
    if (this.child && this.signature === signature && this.child.exitCode == null) {
      return { endpoint: this.endpoint, reused: true }
    }
    this.starting = this.#start(selection, signature, signal)
    try {
      return await this.starting
    } finally {
      this.starting = null
    }
  }

  async #start(selection, signature, signal) {
    await this.stop()
    signal?.throwIfAborted()
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const port = await this.allocatePort()
    const configPath = resolve(this.root, 'server.json')
    const config = {
      host: '127.0.0.1',
      port,
      backend: String(selection.backend || 'cpu'),
      device: 0,
      threads: Math.max(1, Math.min(Math.floor(cpus().length / 2), 8)),
      lazy_load: true,
      max_loaded_models: 1,
      idle_unload_ms: 300000,
      log_request_body: false,
      max_request_body_bytes: 1048576,
      models: [{
        id: 'index',
        family: String(selection.family || ''),
        path: resolve(String(selection.modelPath || '')),
        task: String(selection.task || 'tts'),
        mode: 'offline',
      }],
    }
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
    signal?.throwIfAborted()
    const stdoutPath = resolve(this.root, 'engine.log.out')
    const stderrPath = resolve(this.root, 'engine.log')
    const stdout = openSync(stdoutPath, 'a', 0o600)
    const stderr = openSync(stderrPath, 'a', 0o600)
    let child
    try {
      child = this.spawnImpl(
        resolve(String(selection.runtimePath || '')),
        ['--config', configPath, '--no-ui'],
        {
          cwd: resolve(String(selection.runtimePath || ''), '..'),
          detached: process.platform !== 'win32',
          windowsHide: true,
          shell: false,
          stdio: ['ignore', stdout, stderr],
          env: processEnvironment(),
        },
      )
    } finally {
      closeSync(stdout)
      closeSync(stderr)
    }
    this.child = child
    this.signature = signature
    this.endpoint = `http://127.0.0.1:${port}`
    let startupError = null
    const onError = error => { startupError = error }
    child.once?.('error', onError)
    child.once?.('exit', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.signature = ''
      this.logger?.warn?.('local_tts.engine_exit', { code, signal })
    })
    for (let attempt = 0; attempt < this.healthAttempts; attempt += 1) {
      if (signal?.aborted) { await this.stop(); signal.throwIfAborted() }
      if (startupError) {
        await this.stop()
        throw startupError
      }
      if (child.exitCode != null || this.child !== child) {
        const error = new Error(`audio.cpp exited during startup (${child.exitCode})`)
        error.code = 'local_tts_engine_start_failed'
        throw error
      }
      try {
        const response = await this.fetchImpl(`${this.endpoint}/health`, {
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(1500)]) : AbortSignal.timeout(1500),
        })
        if (response.ok && !signal?.aborted && this.child === child) {
          child.removeListener?.('error', onError)
          return { endpoint: this.endpoint, reused: false }
        }
      } catch {
        // Keep probing until the bounded startup deadline expires.
      }
      await this.sleep(this.healthIntervalMs)
    }
    await this.stop()
    const error = new Error('audio.cpp health check timed out')
    error.code = 'local_tts_engine_start_timeout'
    throw error
  }

  async generate(payload, {
    outputPath,
    signal,
    timeoutMs = 30 * 60 * 1000,
  } = {}) {
    signal?.throwIfAborted()
    if (!this.child || !this.endpoint) {
      const error = new Error('audio.cpp engine is not running')
      error.code = 'local_tts_engine_not_running'
      throw error
    }
    if (!outputPath) throw new TypeError('outputPath is required')
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(new Error('audio.cpp generation timed out')), timeoutMs)
    timeout.unref?.()
    const abort = () => controller.abort(signal?.reason)
    signal?.addEventListener('abort', abort, { once: true })
    const partial = `${outputPath}.part`
    try {
      const response = await this.fetchImpl(`${this.endpoint}/v1/tasks/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        const error = new Error(`audio.cpp generation failed (${response.status}): ${detail.slice(0, 300)}`)
        error.code = 'local_tts_generate_failed'
        throw error
      }
      const result = await response.json()
      controller.signal.throwIfAborted()
      const encoded = String(result?.audio || '')
      if (!encoded || encoded.length > 384 * 1024 * 1024) {
        const error = new Error('audio.cpp returned empty or oversized audio')
        error.code = 'local_tts_invalid_audio'
        throw error
      }
      const audio = Buffer.from(encoded, 'base64')
      assertWav(audio)
      await mkdir(resolve(outputPath, '..'), { recursive: true, mode: 0o700 })
      await writeFile(partial, audio, { mode: 0o600 })
      if (controller.signal.aborted) throw controller.signal.reason
      await rename(partial, outputPath)
      return { path: outputPath, bytes: audio.length }
    } catch (error) {
      await rm(partial, { force: true }).catch(() => {})
      // Closing HTTP alone does not stop native inference. Retire the process
      // before allowing the next queued model/task to acquire the runtime.
      if (controller.signal.aborted) await this.stop()
      throw error
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
    }
  }

  async stop() {
    const child = this.child
    this.signature = ''
    this.endpoint = ''
    if (!child) return
    await this.killTree(child)
    if (this.child === child) this.child = null
  }
}

export {
  defaultKillTree,
  engineSignature,
  processEnvironment,
}
