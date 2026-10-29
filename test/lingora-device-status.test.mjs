import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, statfsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deviceStatus } from '../scripts/lingora-environment.mjs'

const missing = () => { throw Object.assign(new Error('missing'), { code: 'ENOENT' }) }
const probes = {
  platform: 'linux', architecture: () => 'x64', cpuInfo: () => [{ model: 'Fixture CPU' }],
  osRelease: () => '6.8.0', memory: () => 8 * 1024 ** 3,
  stat: () => ({ isDirectory: () => true }), statfs: () => ({ bavail: 123, bsize: 4096 }),
  run: () => { throw new Error('must not execute a command on non-macOS') },
}

test('non-macOS probes report real provider values without running commands', () => {
  assert.deepEqual(deviceStatus('/data', probes), {
    osVersion: '6.8.0', architecture: 'x64', chip: 'Fixture CPU',
    memoryBytes: 8 * 1024 ** 3, availableDiskBytes: 123 * 4096,
  })
})

test('macOS reads product version and CPU fallback with bounded commands', () => {
  const calls = []
  const result = deviceStatus('/data', {
    ...probes, platform: 'darwin', architecture: () => 'arm64', cpuInfo: () => [],
    run: (binary, args, options) => {
      calls.push({ binary, args, options })
      return { status: 0, stdout: binary.endsWith('sw_vers') ? '15.6\n' : 'Apple M4\n' }
    },
  })
  assert.equal(result.osVersion, '15.6')
  assert.equal(result.chip, 'Apple M4')
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].args, ['-productVersion'])
  for (const call of calls) {
    assert.equal(call.options.timeout, 1500)
    assert.equal(call.options.maxBuffer, 16384)
  }
})

test('failed probes remain unknown, including timeout and permission denial', () => {
  assert.deepEqual(deviceStatus('/data', {
    ...probes, platform: 'darwin', architecture: missing, cpuInfo: missing, memory: missing,
    run: () => ({ status: null, error: new Error('timeout') }),
    stat: () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }) },
  }), { osVersion: null, architecture: null, chip: null, memoryBytes: null, availableDiskBytes: null })
})

test('disk probe follows missing parents without creating data directories', t => {
  const base = mkdtempSync(join(tmpdir(), 'lingora-device-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const requested = join(base, 'not-created', 'models')
  let checked
  const result = deviceStatus(requested, {
    ...probes, stat: undefined,
    statfs: directory => { checked = directory; return statfsSync(directory) },
  })
  assert.equal(checked, base)
  assert.equal(existsSync(requested), false)
  assert.ok(Number.isSafeInteger(result.availableDiskBytes))
})

test('full disk is zero while unavailable or invalid capacity remains unknown', () => {
  assert.equal(deviceStatus('/data', { ...probes, statfs: () => ({ bavail: 0, bsize: 4096 }) }).availableDiskBytes, 0)
  for (const statfs of [missing, () => ({ bavail: -1, bsize: 4096 }), () => ({ bavail: Infinity, bsize: 4096 })]) {
    assert.equal(deviceStatus('/data', { ...probes, statfs }).availableDiskBytes, null)
  }
  assert.equal(deviceStatus('/data', { ...probes, memory: () => NaN }).memoryBytes, null)
})
