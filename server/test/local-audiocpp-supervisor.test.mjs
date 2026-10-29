import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AudioCppEngineSupervisor, defaultKillTree } from '../src/voice/local-runtime/engine-supervisor.mjs'

function fakeChild(pid = 4321) {
  const child = new EventEmitter()
  child.pid = pid
  child.exitCode = null
  child.kill = signal => {
    child.exitCode = 0
    child.emit('exit', 0, signal)
    return true
  }
  child.unref = () => {}
  return child
}

test('audio.cpp supervisor writes a private config and reuses the same engine signature', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-engine-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const spawns = []
  const fetches = []
  const supervisor = new AudioCppEngineSupervisor({
    stateDirectory: directory,
    allocatePort: async () => 41414,
    spawnImpl(command, args, options) {
      spawns.push({ command, args, options })
      return fakeChild()
    },
    fetchImpl: async url => {
      fetches.push(String(url))
      return new Response('ok', { status: 200 })
    },
    sleep: async () => {},
  })

  const selection = {
    runtimePath: '/runtime/audiocpp_server',
    runtimeVersion: 'v0.7.4',
    backend: 'metal',
    modelPath: '/models/omnivoice.gguf',
    modelRevision: 'rev-1',
    family: 'omnivoice',
    task: 'tts',
  }
  const first = await supervisor.start(selection)
  const second = await supervisor.start(selection)

  assert.equal(first.endpoint, 'http://127.0.0.1:41414')
  assert.equal(second.reused, true)
  assert.equal(spawns.length, 1)
  assert.deepEqual(spawns[0].args.slice(-1), ['--no-ui'])
  assert.equal(spawns[0].options.shell, false)
  assert.equal(fetches[0], 'http://127.0.0.1:41414/health')
  const config = JSON.parse(await readFile(join(directory, 'audio-cpp', 'server.json'), 'utf8'))
  assert.equal(config.host, '127.0.0.1')
  assert.equal(config.models[0].family, 'omnivoice')
  assert.equal(config.models[0].path, '/models/omnivoice.gguf')
  await supervisor.stop()
})

test('audio.cpp supervisor generates and atomically commits WAV output', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-engine-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const wav = Buffer.from('RIFF0000WAVEfmt ')
  const requests = []
  const supervisor = new AudioCppEngineSupervisor({
    stateDirectory: directory,
    allocatePort: async () => 42424,
    spawnImpl: () => fakeChild(),
    fetchImpl: async (url, options = {}) => {
      if (String(url).endsWith('/health')) return new Response('ok')
      requests.push({ url: String(url), options })
      return Response.json({ audio: wav.toString('base64') })
    },
    sleep: async () => {},
  })
  await supervisor.start({
    runtimePath: '/runtime/audiocpp_server',
    runtimeVersion: 'v0.7.4',
    backend: 'cpu',
    modelPath: '/models/qwen.gguf',
    modelRevision: 'rev-2',
    family: 'qwen3_tts',
    task: 'tts',
  })

  const outputPath = join(directory, 'output.wav')
  const result = await supervisor.generate({
    model: 'index',
    request: { text: '你好', options: {} },
  }, { outputPath })

  assert.equal(result.path, outputPath)
  assert.deepEqual(await readFile(outputPath), wav)
  assert.equal(requests[0].url, 'http://127.0.0.1:42424/v1/tasks/run')
  assert.equal(requests[0].options.method, 'POST')
  await supervisor.stop()
})

test('simultaneous start waits for health and reuses one healthy process', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-start-race-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let entered, release, spawns = 0
  const probing = new Promise(resolve => { entered = resolve })
  const health = new Promise(resolve => { release = resolve })
  const supervisor = new AudioCppEngineSupervisor({
    stateDirectory: directory, allocatePort: async () => 42424,
    spawnImpl: () => { spawns++; return fakeChild() },
    fetchImpl: async () => { entered(); await health; return new Response('ok') },
    killTree: async child => child.kill('SIGTERM'),
  })
  const selection = { runtimePath: '/fixture', modelPath: '/model' }
  const first = supervisor.start(selection)
  await probing
  let returned = false
  const second = supervisor.start(selection).then(value => { returned = true; return value })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(returned, false)
  release(); await first
  assert.equal((await second).reused, true)
  assert.equal(spawns, 1)
  await supervisor.stop()
})

test('cancelled generation stops native inference; already aborted requests never reach HTTP', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-cancel-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let entered, requests = 0, stopped = 0
  const generating = new Promise(resolve => { entered = resolve })
  const supervisor = new AudioCppEngineSupervisor({
    stateDirectory: directory, allocatePort: async () => 42424,
    spawnImpl: () => fakeChild(),
    killTree: async child => { stopped++; child.kill('SIGTERM') },
    fetchImpl: async (url, { signal }) => {
      if (url.endsWith('/health')) return new Response('ok')
      requests++; entered()
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    },
  })
  await supervisor.start({ runtimePath: '/fixture', modelPath: '/model' })
  const controller = new AbortController()
  const result = supervisor.generate({}, { outputPath: join(directory, 'cancelled.wav'), signal: controller.signal })
  await generating; controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(stopped, 1)
  assert.equal(supervisor.child, null)
  await assert.rejects(supervisor.generate({}, { outputPath: join(directory, 'never.wav'), signal: controller.signal }), { name: 'AbortError' })
  assert.equal(requests, 1)
})

test('process retirement waits for exit and escalates an unresponsive process', async () => {
  const child = fakeChild()
  const signals = []
  await defaultKillTree(child, {
    platform: 'darwin', graceMs: 5,
    killImpl: (_pid, signal) => {
      signals.push(signal)
      if (signal === 'SIGKILL') child.kill(signal)
    },
  })
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL'])
  assert.equal(child.exitCode, 0)
})

test('cancel during cold start retires the unhealthy process before retry', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'qwaudio-cold-cancel-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  let entered, stopped = 0, healthy = false
  const probing = new Promise(resolve => { entered = resolve })
  const supervisor = new AudioCppEngineSupervisor({
    stateDirectory: directory, allocatePort: async () => 42424,
    spawnImpl: () => fakeChild(), sleep: async () => {},
    killTree: async child => { stopped++; child.kill('SIGTERM') },
    fetchImpl: async (_url, { signal }) => {
      if (healthy) return new Response('ok')
      entered()
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    },
  })
  const controller = new AbortController()
  const selection = { runtimePath: '/fixture', modelPath: '/model' }
  const pending = supervisor.start(selection, { signal: controller.signal })
  await probing; controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(stopped, 1)
  healthy = true
  assert.equal((await supervisor.start(selection)).reused, false)
  await supervisor.stop()
})
