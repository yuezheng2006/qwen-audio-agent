import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { access, chmod, mkdir, readFile, readdir, rename, rm, writeFile, stat, realpath } from 'node:fs/promises'
import { promisify } from 'node:util'
import { basename, isAbsolute, join, normalize, relative, resolve } from 'node:path'
import { resolveAudioCppRuntime } from '../../../shared/local-models/runtime-catalog.mjs'
import { downloadModelAsset } from './downloader.mjs'

const execFile = promisify(execFileCallback)
const installations = new Map()

function safeArchiveEntries(listing) {
  for (const raw of String(listing || '').split(/\r?\n/)) {
    const value = raw.trim()
    if (!value) continue
    const path = normalize(value.replaceAll('\\', '/'))
    if (isAbsolute(path) || path.startsWith('..') || path.includes('\0') || /^[a-z]:/i.test(path)) {
      const error = new Error(`runtime archive contains unsafe path: ${value}`)
      error.code = 'LOCAL_RUNTIME_ARCHIVE_UNSAFE'
      throw error
    }
  }
}

async function locate(root, name) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) {
      const nested = await locate(path, name)
      if (nested) return nested
    } else if (entry.isFile() && entry.name === name) {
      return path
    }
  }
  return ''
}

export class AudioCppRuntimeManager {
  constructor({
    root,
    platform = process.platform,
    arch = process.arch,
    fetchImpl = globalThis.fetch,
    execFileImpl = execFile,
    downloadImpl = downloadModelAsset,
    runtimeResolver = resolveAudioCppRuntime,
  } = {}) {
    this.root = root
    this.platform = platform
    this.arch = arch
    this.fetchImpl = fetchImpl
    this.execFile = execFileImpl
    this.download = downloadImpl
    this.resolveRuntime = runtimeResolver
  }

  // Read-only inspection: never calls ensure(), chmod(), download or the executable.
  async inspect(backend) {
    let runtime
    try { runtime = this.describe(backend) } catch {
      return { status: 'missing', code: 'local_runtime_platform_unsupported', detail: '当前平台或后端没有受管理的 audio.cpp 运行时。' }
    }
    const target = resolve(this.root, `${runtime.version}-${runtime.id}`)
    const base = { expectedVersion: runtime.version, backend: runtime.backend }
    try {
      const saved = JSON.parse(await readFile(join(target, 'runtime.json'), 'utf8'))
      if (saved.schema !== 'qwen-audio-agent/audio-cpp-runtime/v1'
        || saved.version !== runtime.version || saved.backend !== runtime.backend
        || JSON.stringify(saved.artifacts) !== JSON.stringify(runtime.artifacts.map(({ name, sha256 }) => ({ name, sha256 })))
        || typeof saved.executable !== 'string' || basename(saved.executable) !== runtime.executable) {
        return { ...base, status: 'missing', code: 'local_runtime_invalid', detail: '运行时安装记录不匹配，请修复本地运行时。' }
      }
      const path = await realpath(resolve(target, saved.executable))
      const inside = relative(await realpath(target), path)
      if (!inside || inside.startsWith('..') || isAbsolute(inside) || !(await stat(path)).isFile()) {
        return { ...base, status: 'missing', code: 'local_runtime_invalid', detail: '运行时程序路径无效，请修复本地运行时。' }
      }
      await access(path, this.platform === 'win32' ? constants.F_OK : constants.X_OK)
      return { ...base, status: 'configured', version: saved.version, path }
    } catch (error) {
      return { ...base, status: error.code === 'ENOENT' ? 'missing' : 'unverified', code: 'local_runtime_unavailable', detail: error.code === 'ENOENT' ? '本地运行时尚未安装或文件缺失。' : '无法读取或执行本地运行时，请检查安装与权限。' }
    }
  }

  async ensure(backend) {
    const runtime = this.resolveRuntime({
      platform: this.platform,
      arch: this.arch,
      backend,
    })
    const target = resolve(this.root, `${runtime.version}-${runtime.id}`)
    if (!installations.has(target)) {
      const pending = this.install(runtime, target).finally(() => installations.delete(target))
      installations.set(target, pending)
    }
    return installations.get(target)
  }

  async install(runtime, target) {
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const lock = `${target}.install-lock`
    try {
      await mkdir(lock, { mode: 0o700 })
    } catch (error) {
      if (error.code === 'EEXIST') {
        const busy = new Error(`本地运行时安装正在进行；若安装进程已退出，请移除锁目录后重试：${lock}`)
        busy.code = 'LOCAL_RUNTIME_INSTALL_BUSY'
        throw busy
      }
      throw error
    }
    try {
      return await this.installLocked(runtime, target)
    } finally {
      await rm(lock, { recursive: true, force: true })
    }
  }

  async installLocked(runtime, target) {
    const marker = join(target, 'runtime.json')
    try {
      const saved = JSON.parse(await readFile(marker, 'utf8'))
      if (saved.schema === 'qwen-audio-agent/audio-cpp-runtime/v1'
        && saved.version === runtime.version && saved.backend === runtime.backend
        && JSON.stringify(saved.artifacts) === JSON.stringify(runtime.artifacts.map(({ name, sha256 }) => ({ name, sha256 })))
        && typeof saved.executable === 'string' && basename(saved.executable) === runtime.executable) {
        const path = resolve(target, saved.executable)
        const resolved = await realpath(path)
        const inside = relative(await realpath(target), resolved)
        if (inside && !inside.startsWith('..') && !isAbsolute(inside) && (await stat(resolved)).isFile()) {
          await chmod(resolved, 0o700)
          return path
        }
      }
    } catch {}

    const staging = `${target}.staging-${process.pid}-${randomUUID()}`
    const downloads = join(staging, '.downloads')
    await mkdir(downloads, { recursive: true, mode: 0o700 })
    try {
      for (const artifact of runtime.artifacts) {
        const archive = join(downloads, artifact.name)
        await this.download({
          url: artifact.url,
          destination: archive,
          sha256: artifact.sha256,
          allowedHosts: [
            'github.com',
            'objects.githubusercontent.com',
            'release-assets.githubusercontent.com',
            'github-releases.githubusercontent.com',
          ],
          fetchImpl: this.fetchImpl,
        })
        const listed = await this.execFile('tar', ['-tf', archive], {
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        })
        safeArchiveEntries(listed.stdout)
        const verbose = await this.execFile('tar', ['-tvf', archive], {
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        })
        if (String(verbose.stdout).split(/\r?\n/).some(line => /^[lh]/.test(line))) {
          const error = new Error('runtime archive contains links')
          error.code = 'LOCAL_RUNTIME_ARCHIVE_UNSAFE'
          throw error
        }
        await this.execFile('tar', ['-xf', archive, '-C', staging], {
          maxBuffer: 16 * 1024 * 1024,
          windowsHide: true,
        })
      }
      await rm(downloads, { recursive: true, force: true })
      const executable = await locate(staging, runtime.executable)
      if (!executable) {
        const error = new Error(`runtime archive is missing ${runtime.executable}`)
        error.code = 'LOCAL_RUNTIME_EXECUTABLE_MISSING'
        throw error
      }
      await chmod(executable, 0o700)
      await writeFile(join(staging, 'runtime.json'), `${JSON.stringify({
        schema: 'qwen-audio-agent/audio-cpp-runtime/v1',
        version: runtime.version,
        backend: runtime.backend,
        executable: relative(staging, executable),
        artifacts: runtime.artifacts.map(({ name, sha256 }) => ({ name, sha256 })),
      }, null, 2)}\n`, { mode: 0o600 })
      const backup = `${staging}.previous`
      let hadPrevious = false
      try { await rename(target, backup); hadPrevious = true } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
      try { await rename(staging, target) } catch (error) {
        if (hadPrevious) await rename(backup, target)
        throw error
      }
      if (hadPrevious) await rm(backup, { recursive: true, force: true })
      return join(target, relative(staging, executable))
    } catch (error) {
      await rm(staging, { recursive: true, force: true })
      throw error
    }
  }

  describe(backend) {
    const runtime = this.resolveRuntime({
      platform: this.platform,
      arch: this.arch,
      backend,
    })
    return { ...runtime, root: this.root, archiveNames: runtime.artifacts.map(item => basename(item.name)) }
  }
}

export { safeArchiveEntries }

