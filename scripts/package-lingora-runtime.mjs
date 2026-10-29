/**
 * Stage the JavaScript Gateway runtime used by the Lingora Tauri bundle.
 *
 * The staged directory is ignored by git and is intentionally rebuilt by a
 * release build. Keeping this step explicit prevents the Rust host from
 * silently depending on the repository's development node_modules.
 */

import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolveRuntimePaths } from '../shared/runtime-paths.mjs'
import { SMART_TURN_MODEL_SHA256 } from '../server/src/voice/cascade/smart-turn-model.mjs'
import { SILERO_MODEL_SHA256 } from '../server/src/voice/cascade/silero-vad.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const target = resolve(root, 'clients/lingora-desktop/runtime')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const runtimePackage = {
  name: '@lingora/local-runtime',
  private: true,
  version: manifest.version,
  type: 'module',
  dependencies: manifest.dependencies || {},
}

mkdirSync(target, { recursive: true })
rmSync(join(target, '.run'), { recursive: true, force: true })

for (const directory of ['scripts', 'server', 'shared', 'config']) {
  rmSync(join(target, directory), { recursive: true, force: true })
  cpSync(join(root, directory), join(target, directory), {
    recursive: true,
    force: true,
    filter: source => !['node_modules', '.run', '.git', 'runtime', 'test', 'tests'].includes(basename(source)) && !basename(source).startsWith('.env'),
  })
}

writeFileSync(join(target, 'package.json'), `${JSON.stringify(runtimePackage, null, 2)}\n`)

const vadModelSource = process.env.CASCADE_VAD_MODEL_PATH || join(resolveRuntimePaths().modelDirectory, 'silero-vad', 'silero_vad.onnx')
const vadModelTarget = join(target, 'models', 'silero-vad')
rmSync(vadModelTarget, { recursive: true, force: true })
if (existsSync(vadModelSource)) {
  const bytes = readFileSync(vadModelSource)
  if (createHash('sha256').update(bytes).digest('hex') !== SILERO_MODEL_SHA256) {
    throw new Error('Refusing to bundle an unverified Silero VAD model')
  }
  mkdirSync(vadModelTarget, { recursive: true })
  writeFileSync(join(vadModelTarget, 'silero_vad.onnx'), bytes)
  copyFileSync(join(root, 'config/licenses/Silero-VAD-LICENSE.txt'), join(vadModelTarget, 'LICENSE.txt'))
}

const turnModelSource = process.env.CASCADE_SMART_TURN_MODEL_PATH || join(resolveRuntimePaths().modelDirectory, 'smart-turn', 'smart-turn-v3.2-cpu.onnx')
const turnModelTarget = join(target, 'models', 'smart-turn')
rmSync(turnModelTarget, { recursive: true, force: true })
if (existsSync(turnModelSource)) {
  const bytes = readFileSync(turnModelSource)
  if (createHash('sha256').update(bytes).digest('hex') !== SMART_TURN_MODEL_SHA256) throw new Error('Refusing to bundle an unverified Smart Turn model')
  mkdirSync(turnModelTarget, { recursive: true })
  writeFileSync(join(turnModelTarget, 'smart-turn-v3.2-cpu.onnx'), bytes)
  copyFileSync(join(root, 'config/licenses/Smart-Turn-LICENSE.txt'), join(turnModelTarget, 'LICENSE.txt'))
}

// Include the pinned native backend and model when installed on the build host.
const omniManifest = JSON.parse(readFileSync(join(root, 'config/omni-asr-manifest.json'), 'utf8'))
const omniPaths = resolveRuntimePaths()
const omniGroups = [
  [join(omniPaths.dataDirectory, 'runtimes/sglang-omni-v1.16.0/bin'), join(target, 'runtimes/omni/bin'), omniManifest.runtimeFiles],
  [join(omniPaths.modelDirectory, 'omni-qwen3-asr-0.6b-4bit'), join(target, 'models/omni-qwen3-asr-0.6b-4bit'), omniManifest.model.files],
]
for (const [, destination] of omniGroups) rmSync(destination, { recursive: true, force: true })
if (process.platform === 'darwin' && process.arch === 'arm64' && omniGroups.every(([source, , files]) => Object.keys(files).every(name => existsSync(join(source, name))))) {
  for (const [source, destination, files] of omniGroups) {
    mkdirSync(destination, { recursive: true })
    for (const [name, hash] of Object.entries(files)) {
      if (createHash('sha256').update(readFileSync(join(source, name))).digest('hex') !== hash) throw new Error(`Unverified Omni asset: ${name}`)
      copyFileSync(join(source, name), join(destination, name))
    }
  }
  chmodSync(join(target, 'runtimes/omni/bin/qwen3_asr_server'), 0o755)
  console.log('Bundled pinned SGLang Omni native runtime and Qwen3-ASR model')
}

const nodeSource = process.env.LINGORA_NODE_BINARY
  || (
    process.platform === 'darwin' && existsSync('/opt/homebrew/bin/node')
      ? realpathSync('/opt/homebrew/bin/node')
      : process.execPath
  )
const bundledNode = join(target, process.platform === 'win32' ? 'node.exe' : 'node')
copyFileSync(nodeSource, bundledNode)
if (process.platform !== 'win32') chmodSync(bundledNode, 0o755)
if (process.platform === 'darwin') {
  const clearNodeAttributes = spawnSync('xattr', ['-c', bundledNode], {
    encoding: 'utf8',
  })
  if (clearNodeAttributes.status !== 0) {
    throw new Error(`xattr failed for ${bundledNode}: ${clearNodeAttributes.stderr || clearNodeAttributes.stdout}`)
  }
}

function commandOutput(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`)
  }
  return result.stdout
}

function macDependencyPaths(file) {
  return commandOutput('otool', ['-L', file])
    .split('\n')
    .slice(1)
    .map(line => line.trim().split(' (compatibility')[0])
    .filter(Boolean)
}

function macNodeDependencySource(dependency, owner, ownerSource) {
  const name = dependency.split('/').pop()
  const loaderRelative = dependency.startsWith('@loader_path/')
    ? join(dirname(ownerSource), dependency.slice('@loader_path/'.length))
    : null
  const candidates = [
    dependency,
    loaderRelative,
    join(dirname(ownerSource), name),
    join(dirname(nodeSource), '..', 'lib', name),
    join('/opt/homebrew/lib', name),
    join('/usr/local/lib', name),
    join('/opt/homebrew/opt/node/lib', name),
    join('/usr/local/opt/node/lib', name),
    join(dirname(owner), name),
  ].filter(Boolean)
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return realpathSync(candidate)
    } catch {
      // Try the next known Node/Homebrew location.
    }
  }
  return null
}

function stageMacNodeDependencies(file, original = nodeSource) {
  const libraryDir = join(target, 'lib')
  mkdirSync(libraryDir, { recursive: true })
  const stagedBySource = new Map()
  const owners = new Map([[file, false]])
  const sourceByOwner = new Map([[file, original]])
  const queue = [file]

  while (queue.length) {
    const owner = queue.shift()
    const ownerIsExecutable = owners.get(owner) === false
    const ownerSource = sourceByOwner.get(owner) || owner
    for (const dependency of macDependencyPaths(owner)) {
      if (dependency.startsWith('/usr/lib/') || dependency.startsWith('/System/')) continue
      const source = macNodeDependencySource(dependency, owner, ownerSource)
      if (!source) {
        throw new Error(`Cannot stage macOS Node dependency ${dependency} required by ${owner}`)
      }
      const name = source.split('/').pop()
      const destination = join(libraryDir, name)
      if (!stagedBySource.has(source)) {
        cpSync(source, destination, { force: true })
        chmodSync(destination, 0o755)
        if (process.platform === 'darwin') {
          const clearAttributes = spawnSync('xattr', ['-c', destination], {
            encoding: 'utf8',
          })
          if (clearAttributes.status !== 0) {
            throw new Error(`xattr failed for ${destination}: ${clearAttributes.stderr || clearAttributes.stdout}`)
          }
        }
        stagedBySource.set(source, destination)
        owners.set(destination, true)
        sourceByOwner.set(destination, source)
        queue.push(destination)
      }
      const replacement = ownerIsExecutable
        ? `@loader_path/lib/${name}`
        : `@loader_path/${name}`
      const result = spawnSync('install_name_tool', [
        '-change', dependency, replacement, owner,
      ], { encoding: 'utf8' })
      if (result.status !== 0) {
        throw new Error(`install_name_tool failed for ${owner}: ${result.stderr || result.stdout}`)
      }
    }
    if (!ownerIsExecutable) {
      const name = owner.split('/').pop()
      const result = spawnSync('install_name_tool', [
        '-id', `@loader_path/${name}`, owner,
      ], { encoding: 'utf8' })
      if (result.status !== 0) {
        throw new Error(`install_name_tool failed to set ${owner}: ${result.stderr || result.stdout}`)
      }
    }
  }

  for (const staged of stagedBySource.values()) {
    const result = spawnSync('codesign', [
      '--force', '--sign', '-', '--timestamp=none', staged,
    ], { encoding: 'utf8' })
    if (result.status !== 0) {
      throw new Error(`codesign failed for ${staged}: ${result.stderr || result.stdout}`)
    }
  }
  const signedNode = spawnSync('codesign', [
    '--force', '--sign', '-', '--timestamp=none', file,
  ], { encoding: 'utf8' })
  if (signedNode.status !== 0) {
    throw new Error(`codesign failed for ${file}: ${signedNode.stderr || signedNode.stdout}`)
  }
}

rmSync(join(target, 'lib'), { recursive: true, force: true })
if (process.platform === 'darwin') stageMacNodeDependencies(bundledNode)
for (const name of ['ffmpeg', 'ffprobe']) {
  const source = process.env[`LINGORA_${name.toUpperCase()}_BINARY`] || commandOutput('which', [name]).trim()
  if (!source || !existsSync(source)) throw new Error(`Missing build dependency: ${name}`)
  const output = join(target, process.platform === 'win32' ? `${name}.exe` : name)
  copyFileSync(realpathSync(source), output)
  if (process.platform !== 'win32') chmodSync(output, 0o755)
  if (process.platform === 'darwin') stageMacNodeDependencies(output, realpathSync(source))
}


const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const install = spawnSync(npm, [
  'install',
  '--omit=dev',
  '--ignore-scripts',
  '--no-audit',
  '--no-fund',
  '--package-lock=false',
], {
  cwd: target,
  stdio: 'inherit',
})

if (install.error) throw install.error
if (install.status !== 0) {
  process.exitCode = install.status || 1
  process.stderr.write('Lingora runtime dependency staging failed.\n')
  process.exit()
}

if (!existsSync(join(target, 'node_modules'))) {
  throw new Error('Lingora runtime dependency staging produced no node_modules directory.')
}

process.stdout.write(`Lingora runtime staged at ${target}\n`)
