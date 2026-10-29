import { levelPcm16Wav } from './audio-level.mjs'
import { constants } from 'node:fs'
import { assertRuntimeCompatibility, runtimeCompatibility } from '../../../../shared/local-models/runtime-compatibility.mjs'
import { access, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { buildAudioCppRequest } from './request-builders.mjs'

export class LocalAudioCppRuntime {
  constructor({
    manager,
    supervisor,
    runtimePath,
    inspectRuntime,
    outputDirectory,
    backend = 'cpu',
    levelAudio = true,
  } = {}) {
    if (!manager || !supervisor || !runtimePath || !outputDirectory) {
      throw new TypeError('manager, supervisor, runtimePath and outputDirectory are required')
    }
    this.levelAudio = levelAudio
    this.manager = manager
    this.supervisor = supervisor
    this.inspectRuntime = inspectRuntime
    this.runtimePath = runtimePath
    this.outputDirectory = outputDirectory
    this.backend = backend
    this.activeModelId = ''
    this.operations = Promise.resolve()
    this.closed = false
    this.lifetime = new AbortController()
  }

  // A model selection and its generation are one operation. Locking only start()
  // allows another request to replace the model before the first task executes.
  #enqueue(operation, signal) {
    if (this.closed) return Promise.reject(new Error('本地语音运行时已关闭。'))
    const combined = signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal
    const pending = this.operations.then(() => {
      combined.throwIfAborted()
      return operation(combined)
    })
    this.operations = pending.catch(() => {})
    return new Promise((resolve, reject) => {
      const abort = () => reject(combined.reason)
      if (combined.aborted) abort()
      else combined.addEventListener('abort', abort, { once: true })
      pending.then(resolve, reject).finally(() => combined.removeEventListener('abort', abort))
    })
  }

  async #selection(id, backend = this.backend, model = null) {
    model ||= await this.manager.resolveInstalled(id)
    const resolved = typeof this.runtimePath === 'function'
      ? await this.runtimePath(backend, model.engineMinimum)
      : this.runtimePath
    const runtimePath = typeof resolved === 'string' ? resolved : resolved.path
    const runtimeVersion = typeof resolved === 'string' ? '' : resolved.version
    assertRuntimeCompatibility(runtimeVersion, model.engineMinimum)
    return {
      ...model,
      runtimePath,
      runtimeVersion,
      backend,
      task: model.task || 'tts',
    }
  }

  async readiness(id) {
    const model = await this.manager.resolveInstalled(id)
    const runtime = this.inspectRuntime ? await this.inspectRuntime(this.backend) : null
    if (!runtime) return { status: 'unverified', detail: '自定义运行时的版本无法确认；请使用受管理的 audio.cpp 运行时。' }
    if (runtime.status !== 'configured') return runtime
    const compatibility = runtimeCompatibility(runtime.version, model.engineMinimum)
    if (compatibility !== 'compatible') return {
      status: compatibility === 'incompatible' ? 'missing' : 'unverified',
      detail: compatibility === 'incompatible' ? `本地运行时 ${runtime.version} 低于模型要求的 ${model.engineMinimum}，请更新运行时。` : '无法确认模型与运行时的版本兼容性。',
    }
    return { status: 'configured', detail: `本地模型文件和运行时 ${runtime.version} 安装记录匹配，满足最低版本 ${model.engineMinimum}，无需云端密钥；参考音频和实际合成尚未验证。` }
  }

  start(id, { backend = this.backend, signal } = {}) {
    return this.#enqueue(async signal => {
      try {
        const selection = await this.#selection(id, backend)
        signal.throwIfAborted()
        const started = await this.supervisor.start(selection, { signal })
        signal.throwIfAborted()
        this.activeModelId = id
        this.backend = backend
        return { modelId: id, status: 'running', backend, ...started }
      } catch (error) {
        if (signal.aborted) await this.supervisor.stop()
        this.activeModelId = ''
        throw error
      }
    }, signal)
  }

  status(id) {
    const running = this.activeModelId === id
      && (!('child' in this.supervisor) || Boolean(this.supervisor.child && this.supervisor.endpoint))
    return {
      modelId: id,
      status: running ? 'running' : 'stopped',
      backend: this.backend,
    }
  }

  stop(id) {
    return this.#enqueue(async () => {
      if (!id || this.activeModelId === id) {
        await this.supervisor.stop()
        this.activeModelId = ''
      }
      return { modelId: id, status: 'stopped' }
    })
  }

  synthesize(input = {}, { signal } = {}) {
    // Snapshot top-level options before waiting behind another job.
    const snapshot = { ...input, ...(input.options ? { options: { ...input.options } } : {}) }
    return this.#enqueue(signal => this.#synthesize(snapshot, { signal }), signal)
  }

  async #synthesize(input, { signal }) {
    const modelId = String(input.modelId || '').trim()
    const model = await this.manager.resolveInstalled(modelId)
    const payload = buildAudioCppRequest({ ...input, model })
    if (payload.request.voice_ref) {
      try {
        const file = await stat(payload.request.voice_ref)
        if (!file.isFile() || !file.size) throw new Error('empty reference')
        await access(payload.request.voice_ref, constants.R_OK)
      } catch {
        const error = new Error('克隆参考音频不存在、为空或无法读取，请重新选择录音。')
        error.code = 'local_reference_unavailable'
        throw error
      }
    }
    await mkdir(this.outputDirectory, { recursive: true, mode: 0o700 })
    const outputPath = resolve(this.outputDirectory, `${randomUUID()}.wav`)
    const referencePath = resolve(this.outputDirectory, `${randomUUID()}-reference.wav`)
    const enabled = this.levelAudio && input.normalizeLoudness !== false
    let referenceLevel = { applied: false, reason: 'disabled_or_no_reference' }
    try {
      if (enabled && payload.request.voice_ref) {
        const size = (await stat(payload.request.voice_ref)).size
        if (size <= 16 * 1024 * 1024) {
          const reference = levelPcm16Wav(await readFile(payload.request.voice_ref), { onlyBelowDb: -30 })
          referenceLevel = reference.level
          if (reference.level.applied) {
            await writeFile(referencePath, reference.audio, { mode: 0o600 })
            payload.request.voice_ref = referencePath
          }
        } else referenceLevel = { applied: false, reason: 'reference_too_large' }
      }
      signal?.throwIfAborted()
      const selection = await this.#selection(modelId, input.backend || this.backend, model)
      signal.throwIfAborted()
      await this.supervisor.start(selection, { signal })
      signal.throwIfAborted()
      this.activeModelId = modelId
      this.backend = selection.backend
      await this.supervisor.generate(payload, { outputPath, signal })
      signal.throwIfAborted()
      const rawAudio = await readFile(outputPath)
      const output = enabled ? levelPcm16Wav(rawAudio) : { audio: rawAudio, level: { applied: false, reason: 'disabled' } }
      return { audio: output.audio, modelId, leveling: { reference: referenceLevel, output: output.level }, ...(input.includeRawAudio ? { rawAudio } : {}) }
    } catch (error) {
      if (signal.aborted) {
        await this.supervisor.stop()
        this.activeModelId = ''
      }
      throw error
    } finally {
      await Promise.all([outputPath, referencePath].map(path => rm(path, { force: true }).catch(() => {})))
    }
  }

  close() {
    this.closed = true
    this.lifetime.abort(new DOMException('本地语音运行时已关闭。', 'AbortError'))
    return this.operations.then(async () => {
      await this.supervisor.stop()
      this.activeModelId = ''
    })
  }
}
