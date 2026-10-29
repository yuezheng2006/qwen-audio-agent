import assert from 'node:assert/strict'
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { AudioCppRuntimeManager } from '../server/src/local-models/runtime-manager.mjs'

const runtime = { id: 'test-cpu', version: 'test-1', backend: 'cpu', executable: 'test-server', artifacts: [{ name: 'runtime.tar.gz', sha256: 'abc', url: 'https://github.com/test/runtime' }] }
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'qwen-runtime-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  let downloads = 0
  let fail = false
  const options = {
    root, runtimeResolver: () => runtime,
    downloadImpl: async () => { downloads++; if (fail) throw new Error('network unavailable') },
    execFileImpl: async (_cmd, args) => {
      if (args[0] === '-tf') return { stdout: 'test-server\n' }
      if (args[0] === '-tvf') return { stdout: '-rwx------ test-server\n' }
      await writeFile(join(args[3], 'test-server'), 'verified fixture binary')
      return { stdout: '' }
    },
  }
  return { root, options, count: () => downloads, fail: value => { fail = value } }
}

test('concurrent callers and manager instances share installation; subsequent calls reuse verified metadata', async t => {
  const f = await fixture(t)
  const a = new AudioCppRuntimeManager(f.options)
  const b = new AudioCppRuntimeManager(f.options)
  const [first, second] = await Promise.all([a.ensure('cpu'), b.ensure('cpu')])
  assert.equal(first, second)
  assert.equal(f.count(), 1)
  assert.equal(await a.ensure('cpu'), first)
  assert.equal(f.count(), 1)
  assert.equal((await readdir(f.root)).some(name => name.includes('staging') || name.includes('lock')), false)
})

test('failed download preserves old files, removes owned locks and allows retry', async t => {
  const f = await fixture(t)
  const manager = new AudioCppRuntimeManager(f.options)
  const target = join(f.root, 'test-1-test-cpu')
  await mkdir(target)
  await writeFile(join(target, 'keep.txt'), 'previous install')
  f.fail(true)
  await assert.rejects(manager.ensure('cpu'), /network unavailable/)
  assert.equal(await readFile(join(target, 'keep.txt'), 'utf8'), 'previous install')
  assert.equal((await readdir(f.root)).some(name => name.includes('staging') || name.includes('lock')), false)
  f.fail(false)
  assert.equal(await readFile(await manager.ensure('cpu'), 'utf8'), 'verified fixture binary')
})

test('rejects a cached executable outside the runtime and reinstalls', async t => {
  const f = await fixture(t)
  const target = join(f.root, 'test-1-test-cpu')
  await mkdir(target)
  await writeFile(join(f.root, 'test-server'), 'outside')
  await writeFile(join(target, 'runtime.json'), JSON.stringify({
    schema: 'qwen-audio-agent/audio-cpp-runtime/v1', version: runtime.version, backend: 'cpu',
    executable: '../test-server', artifacts: runtime.artifacts.map(({ name, sha256 }) => ({ name, sha256 })),
  }))
  const manager = new AudioCppRuntimeManager(f.options)
  assert.equal(await manager.ensure('cpu'), join(target, 'test-server'))
  assert.equal(f.count(), 1)
  assert.equal(await readFile(join(f.root, 'test-server'), 'utf8'), 'outside')
})

test('does not remove a different installer lock', async t => {
  const f = await fixture(t)
  const lock = join(f.root, 'test-1-test-cpu.install-lock')
  await mkdir(lock)
  await assert.rejects(new AudioCppRuntimeManager(f.options).ensure('cpu'), { code: 'LOCAL_RUNTIME_INSTALL_BUSY' })
  assert.ok((await readdir(f.root)).includes('test-1-test-cpu.install-lock'))
  assert.equal(f.count(), 0)
})
