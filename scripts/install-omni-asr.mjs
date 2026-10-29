// Install only the pinned native Qwen3-ASR runtime and model, never Voxt.app.
import { access, chmod, copyFile, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveRuntimePaths } from '../shared/runtime-paths.mjs'
const run = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
const manifest = JSON.parse(await readFile(join(root, 'config/omni-asr-manifest.json'), 'utf8'))
const paths = resolveRuntimePaths()
const binaryDir = join(paths.dataDirectory, 'runtimes/sglang-omni-v1.16.0/bin')
const modelDir = join(paths.modelDirectory, 'omni-qwen3-asr-0.6b-4bit')
async function verified(path, hash) {
  try {
    const digest = createHash('sha256')
    for await (const chunk of createReadStream(path)) digest.update(chunk)
    return digest.digest('hex') === hash
  } catch { return false }
}
async function download(url, path, hash) {
  if (await verified(path, hash)) return
  await mkdir(dirname(path), { recursive: true })
  const partial = `${path}.partial`
  await run('curl', ['-fL', '--retry', '3', '--connect-timeout', '20', '--max-time', '1800', '-C', '-', '-o', partial, url], { timeout: 1900000, maxBuffer: 1024 * 1024 })
  if (!await verified(partial, hash)) {
    await rm(partial, { force: true })
    throw new Error(`SHA-256 mismatch: ${path}. Retry installation.`)
  }
  await rename(partial, path)
}
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Native Omni ASR requires Apple Silicon macOS 26.2 or later')
const { stdout } = await run('sw_vers', ['-productVersion'])
const [major, minor = 0] = stdout.trim().split('.').map(Number)
if (major < 26 || (major === 26 && minor < 2)) throw new Error('This pinned runtime requires macOS 26.2 or later')
const runtimeReady = (await Promise.all(Object.entries(manifest.runtimeFiles).map(([name, hash]) => verified(join(binaryDir, name), hash)))).every(Boolean)
if (!runtimeReady) {
  const archive = process.env.OMNI_RELEASE_ARCHIVE || join(paths.cacheDirectory, 'Voxt-1.16.0-macOS.zip')
  if (process.env.OMNI_RELEASE_ARCHIVE) {
    if (!await verified(archive, manifest.archiveSha256)) throw new Error('Release archive checksum mismatch')
  } else await download(`https://github.com/sgl-project/sglang-omni/releases/download/${manifest.release}/Voxt-1.16.0-macOS.zip`, archive, manifest.archiveSha256)
  const stage = await mkdtemp(join(tmpdir(), 'lingora-omni-install-'))
  try {
    await run('unzip', ['-j', archive, ...Object.keys(manifest.runtimeFiles).map(name => `Voxt.app/Contents/Resources/OmniRuntime/bin/${name}`), '-d', stage])
    for (const [name, hash] of Object.entries(manifest.runtimeFiles)) {
      if (!await verified(join(stage, name), hash)) throw new Error(`Runtime checksum mismatch: ${name}`)
    }
    await mkdir(binaryDir, { recursive: true })
    for (const name of Object.keys(manifest.runtimeFiles)) {
      await copyFile(join(stage, name), join(binaryDir, `${name}.partial`))
      await chmod(join(binaryDir, `${name}.partial`), name === 'qwen3_asr_server' ? 0o755 : 0o644)
      await rename(join(binaryDir, `${name}.partial`), join(binaryDir, name))
    }
  } finally { await rm(stage, { recursive: true, force: true }) }
}
const endpoint = (process.env.HF_ENDPOINT || 'https://huggingface.co').replace(/\/$/, '')
if (!endpoint.startsWith('https://')) throw new Error('HF_ENDPOINT must use HTTPS')
for (const [name, hash] of Object.entries(manifest.model.files)) {
  console.log(`Verifying ${name}`)
  await download(`${endpoint}/${manifest.modelRepo}/resolve/${manifest.model.revision}/${name}`, join(modelDir, name), hash)
}
await access(join(binaryDir, 'qwen3_asr_server'))
console.log('SGLang Omni native MLX + Qwen3-ASR ready. Restart Gateway to select it automatically.')
