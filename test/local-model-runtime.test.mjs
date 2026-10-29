import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveAudioCppRuntime } from '../shared/local-models/runtime-catalog.mjs'
import { safeArchiveEntries } from '../server/src/local-models/runtime-manager.mjs'

test('pins release inputs for macOS arm64 and Windows x64 backends', () => {
  const mac = resolveAudioCppRuntime({ platform: 'darwin', arch: 'arm64', backend: 'metal' })
  assert.equal(mac.version, 'v0.7.4')
  assert.equal(mac.artifacts.length, 1)
  assert.match(mac.artifacts[0].sha256, /^[a-f0-9]{64}$/)

  const windows = ['cpu', 'vulkan', 'cuda'].map(backend => (
    resolveAudioCppRuntime({ platform: 'win32', arch: 'x64', backend })
  ))
  assert.deepEqual(windows.map(item => item.artifacts.length), [1, 1, 2])
  assert.ok(windows.flatMap(item => item.artifacts).every(item => item.url.startsWith('https://github.com/')))
})

test('runtime extraction rejects path traversal before invoking tar extraction', () => {
  assert.doesNotThrow(() => safeArchiveEntries('bin/audiocpp_server\nlib/runtime.dylib\n'))
  assert.throws(() => safeArchiveEntries('../outside\n'), {
    code: 'LOCAL_RUNTIME_ARCHIVE_UNSAFE',
  })
  assert.throws(() => safeArchiveEntries('C:\\outside.exe\n'), {
    code: 'LOCAL_RUNTIME_ARCHIVE_UNSAFE',
  })
})


test('release gates compare numerically and never accept malformed or prerelease versions', async () => {
  const { runtimeCompatibility } = await import('../shared/local-models/runtime-compatibility.mjs')
  assert.equal(runtimeCompatibility('v0.10.0', 'v0.9.1'), 'compatible')
  assert.equal(runtimeCompatibility('v0.7.4', 'v0.9.1'), 'incompatible')
  assert.equal(runtimeCompatibility('v0.7.4', '0.7.4'), 'compatible')
  for (const version of ['', 'v0.9.1-rc1', 'garbage', 'v00.9.1', '9999999999999999999.1.1']) assert.equal(runtimeCompatibility(version, '0.7.4'), 'unknown')
})

test('runtime inspection verifies installation metadata and executable without downloads or mutation', async t => {
  const { AudioCppRuntimeManager } = await import('../server/src/local-models/runtime-manager.mjs')
  const { mkdtemp, mkdir, writeFile, chmod, rm, symlink } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = await mkdtemp(join(tmpdir(), 'runtime-inspect-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const manager = new AudioCppRuntimeManager({ root, platform: 'darwin', arch: 'arm64', downloadImpl() { assert.fail('must not download') }, execFileImpl() { assert.fail('must not execute') } })
  assert.equal((await manager.inspect('metal')).status, 'missing')
  const runtime = manager.describe('metal')
  const dir = join(root, `${runtime.version}-${runtime.id}`)
  await mkdir(dir)
  const marker = { schema: 'qwen-audio-agent/audio-cpp-runtime/v1', version: runtime.version, backend: runtime.backend, executable: runtime.executable, artifacts: runtime.artifacts.map(({ name, sha256 }) => ({ name, sha256 })) }
  await writeFile(join(dir, 'runtime.json'), JSON.stringify(marker))
  const binary = join(dir, runtime.executable)
  await writeFile(binary, 'fixture', { mode: 0o700 })
  assert.equal((await manager.inspect('metal')).version, 'v0.7.4')
  await chmod(binary, 0o600)
  assert.equal((await manager.inspect('metal')).status, 'unverified')
  await chmod(binary, 0o700)
  await writeFile(join(dir, 'runtime.json'), JSON.stringify({ ...marker, version: 'v0.9.1' }))
  assert.equal((await manager.inspect('metal')).status, 'missing')
  await writeFile(join(dir, 'runtime.json'), JSON.stringify(marker))
  await rm(binary)
  await writeFile(join(root, 'outside'), 'fixture', { mode: 0o700 })
  await symlink(join(root, 'outside'), binary)
  assert.equal((await manager.inspect('metal')).status, 'missing')
})
