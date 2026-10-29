import { requiredRuntimeVersion } from '../../../shared/local-models/runtime-compatibility.mjs'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { copyFile, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadLocalModelCatalog } from '../../../shared/local-models/catalog.mjs'
import { createLocalModelManifest } from '../../../shared/local-models/manifest.mjs'
import { resolveLocalModelPath } from '../../../shared/local-models/platform.mjs'
import { LocalModelError, validateManifest } from '../../../shared/local-models/schema.mjs'
import { downloadModelAsset } from './downloader.mjs'
import { LocalModelStore } from './store.mjs'

async function digest(path) {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of fs.createReadStream(path)) { size += chunk.length; hash.update(chunk) }
  return { size, sha256: hash.digest('hex') }
}

function fail(code, message, details) {
  throw new LocalModelError(code, message, details)
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

async function exclusive(path, work, retried = false) {
  let lock
  try {
    lock = await open(path, 'wx', 0o600)
  } catch (error) {
    if (error.code === 'EEXIST') {
      const owner = Number.parseInt(await readFile(path, 'utf8').catch(() => ''), 10)
      if (!retried && !processAlive(owner)) {
        await rm(path, { force: true })
        return exclusive(path, work, true)
      }
      fail('operation_busy', 'model operation already in progress', { status: 409 })
    }
    throw error
  }
  try {
    await lock.writeFile(`${process.pid}\n`)
    return await work()
  } finally {
    await lock.close()
    await rm(path, { force: true })
  }
}

export class LocalModelManager {
  constructor({
    root,
    statePath = join(root, 'state.json'),
    catalog = null,
    fetchImpl = globalThis.fetch,
    runtime = null,
  }) {
    this.root = root
    this.store = new LocalModelStore({ statePath })
    this.catalogInput = catalog
    this.fetchImpl = fetchImpl
    this.runtime = runtime
    this.operations = new Map()
  }

  async #catalog() {
    return this.catalogInput || loadLocalModelCatalog()
  }

  async importAsset({ id, sourcePath, size: expectedSize, sha256: expectedSha256, source = 'managed-import' }) {
    const path = resolveLocalModelPath(this.root, id)
    const sourceInfo = await digest(sourcePath)
    if (expectedSize != null && sourceInfo.size !== expectedSize) fail('LOCAL_MODEL_SIZE_MISMATCH', 'import size mismatch')
    if (expectedSha256 && sourceInfo.sha256 !== expectedSha256) fail('LOCAL_MODEL_CHECKSUM_MISMATCH', 'import checksum mismatch')
    const directory = join(this.root, id)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const staging = `${path}.import-${process.pid}.part`
    await copyFile(sourcePath, staging)
    await rename(staging, path)
    const manifest = createLocalModelManifest({ id, size: sourceInfo.size, sha256: sourceInfo.sha256, source })
    await writeFile(join(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
    await this.store.update(state => {
      state.assets[id] = { ...manifest, path, sourcePath }
      return state
    })
    return manifest
  }

  operation(id) {
    return this.operations.get(id)
      || [...this.operations.values()].find(item => item.id === id)
      || null
  }

  async list() {
    const [catalog, assets] = await Promise.all([this.#catalog(), this.reconcile()])
    return catalog.models.map(model => {
      const operation = this.operation(model.id)
      const asset = assets[model.id]
      return {
        ...model,
        state: operation?.status || asset?.status || 'not-installed',
        ...(asset ? { install: asset } : {}),
        ...(operation ? {
          operation: {
            id: operation.id,
            status: operation.status,
            progress: operation.progress,
            received: operation.received,
            total: operation.total,
            error: operation.error,
          },
        } : {}),
      }
    })
  }

  async get(id) {
    return (await this.list()).find(model => model.id === id) || null
  }

  async install(id, { source = 'modelscope', acceptedLicense = false } = {}) {
    const catalog = await this.#catalog()
    const model = catalog.models.find(item => item.id === id)
    if (!model) fail('model_not_found', `unknown local model: ${id}`, { status: 404 })
    if (model.license?.requiresAcceptance && !acceptedLicense) {
      fail('model_license_not_accepted', 'model license must be accepted before installation')
    }
    if (!catalog.sources[source]) fail('model_source_invalid', `unknown model source: ${source}`)
    if (['queued', 'downloading'].includes(this.operation(id)?.status)) {
      fail('operation_busy', 'model installation is already in progress', { status: 409 })
    }
    const operation = {
      id: randomUUID(),
      modelId: id,
      status: 'queued',
      progress: 0,
      received: 0,
      total: model.size,
      controller: new AbortController(),
      startedAt: Date.now(),
    }
    this.operations.set(id, operation)
    operation.promise = this.#install(model, catalog, source, operation).catch(error => {
      operation.status = error.code === 'LOCAL_MODEL_DOWNLOAD_CANCELLED' ? 'paused' : 'failed'
      operation.error = { code: error.code || 'LOCAL_MODEL_INSTALL_FAILED', message: error.message }
    })
    return { operationId: operation.id, modelId: id, status: operation.status }
  }

  async #install(model, catalog, source, operation) {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const destination = resolveLocalModelPath(this.root, model.id)
    const remotePath = model.remotePath.split('/').map(encodeURIComponent).join('/')
    const url = catalog.sources[source].replace('{remotePath}', remotePath)
    const allowedHosts = Object.values(catalog.sources)
      .map(value => new URL(value.replace('{remotePath}', 'model.gguf')).hostname)
    // ModelScope serves large weights through this HTTPS CDN. Keep redirect hosts explicit.
    if (new URL(url).hostname === 'modelscope.cn') allowedHosts.push('cdn-lfs-cn-1.modelscope.cn')
    return exclusive(join(this.root, `${model.id}.lock`), async () => {
      operation.status = 'downloading'
      const result = await downloadModelAsset({
        url,
        destination,
        expectedBytes: model.size,
        sha256: model.sha256,
        allowedHosts,
        signal: operation.controller.signal,
        fetchImpl: this.fetchImpl,
        onProgress: (received, total) => {
          operation.received = received
          operation.total = total
          operation.progress = total ? received / total : 0
        },
      })
      const manifest = createLocalModelManifest({
        id: model.id,
        size: result.size,
        sha256: result.sha256,
        source,
      })
      await writeFile(join(this.root, model.id, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
      await this.store.update(state => {
        state.assets[model.id] = { ...manifest, path: destination }
        return state
      })
      operation.status = 'installed'
      operation.progress = 1
      return manifest
    })
  }

  async cancel(id) {
    const operation = this.operation(id)
    if (!operation) fail('model_operation_not_found', `unknown model operation: ${id}`, { status: 404 })
    operation.controller.abort()
    await operation.promise
    return { operationId: operation.id, modelId: operation.modelId, status: operation.status }
  }

  async verify(id) {
    const model = await this.get(id)
    if (!model) fail('model_not_found', `unknown local model: ${id}`, { status: 404 })
    const result = await digest(resolveLocalModelPath(this.root, id)).catch(() => null)
    const valid = Boolean(result && result.size === model.size && result.sha256 === model.sha256)
    await this.store.update(state => {
      if (state.assets[id]) state.assets[id].status = valid ? 'ready' : 'corrupt'
      return state
    })
    return { id, status: valid ? 'ready' : 'corrupt', valid }
  }

  async importModel({ path, acceptedLicense = false }) {
    const info = await digest(path)
    const catalog = await this.#catalog()
    const model = catalog.models.find(item => item.size === info.size && item.sha256 === info.sha256)
    if (!model) fail('model_import_unrecognized', 'file does not match any catalog model')
    if (model.license?.requiresAcceptance && !acceptedLicense) {
      fail('model_license_not_accepted', 'model license must be accepted before import')
    }
    const manifest = await this.importAsset({
      id: model.id,
      sourcePath: path,
      size: model.size,
      sha256: model.sha256,
      source: 'managed-import',
    })
    return { modelId: model.id, status: manifest.status }
  }

  async remove(id) {
    const state = await this.store.load()
    await rm(join(this.root, id), { recursive: true, force: true })
    delete state.assets[id]
    await this.store.save(state)
    return { id, status: 'removed' }
  }

  async reconcile() {
    const state = await this.store.load()
    for (const [id, asset] of Object.entries(state.assets)) {
      const path = resolveLocalModelPath(this.root, id)
      try {
        validateManifest(JSON.parse(await readFile(join(this.root, id, 'manifest.json'), 'utf8')))
        await stat(path)
        asset.status = asset.status === 'corrupt' ? 'corrupt' : 'ready'
        asset.path = path
      } catch {
        asset.status = 'missing'
        asset.path = path
      }
    }
    await this.store.save(state)
    return state.assets
  }

  async repair(id) {
    const asset = (await this.store.load()).assets[id]
    if (asset?.sourcePath) {
      return this.importAsset({ id, sourcePath: asset.sourcePath, size: asset.size, sha256: asset.sha256, source: asset.source })
    }
    return this.install(id, { source: asset?.source || 'modelscope', acceptedLicense: true })
  }

  async prune() {
    const names = await fs.promises.readdir(this.root).catch(() => [])
    const removed = []
    for (const name of names) {
      if (!name.endsWith('.part')) continue
      await rm(join(this.root, name), { force: true })
      removed.push(name)
    }
    return { status: 'ok', removed }
  }

  async runtimeStatus(id) {
    return this.runtime?.status?.(id) || { modelId: id, status: 'stopped' }
  }

  async startRuntime(id, options) {
    if (!this.runtime?.start) fail('local_runtime_unavailable', 'local audio.cpp runtime is unavailable', { status: 503 })
    return this.runtime.start(id, options)
  }

  async stopRuntime(id) {
    if (!this.runtime?.stop) return { modelId: id, status: 'stopped' }
    return this.runtime.stop(id)
  }

  async saveReference({ bytes, mime }) {
    const extensions = {
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/ogg': 'ogg',
      'audio/webm': 'webm',
      'audio/flac': 'flac',
    }
    const normalized = String(mime || '').toLowerCase()
    const extension = extensions[normalized]
    if (!extension || !Buffer.isBuffer(bytes) || bytes.length === 0) {
      fail('reference_audio_invalid', '参考音频格式不受支持。', { status: 400 })
    }
    if (bytes.length > 8 * 1024 * 1024) {
      fail('reference_audio_too_large', '参考音频不能超过 8 MB。', { status: 400 })
    }
    const directory = join(this.root, 'references')
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const path = join(directory, `${randomUUID()}.${extension}`)
    await writeFile(path, bytes, { mode: 0o600 })
    return { path, mime: normalized }
  }

  async resolveInstalled(id) {
    const catalog = await this.#catalog()
    const model = catalog.models.find(item => item.id === id)
    if (!model) fail('model_not_found', `unknown local model: ${id}`, { status: 404 })
    const asset = (await this.reconcile())[id]
    if (asset?.status !== 'ready') fail('model_not_installed', `local model is not installed: ${id}`, { status: 409 })
    return { ...model, engineMinimum: requiredRuntimeVersion(model.engineMinimum, catalog.engine?.minimum || catalog.engine?.version), modelPath: asset.path }
  }
}
