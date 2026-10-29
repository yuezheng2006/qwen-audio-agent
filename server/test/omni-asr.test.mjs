import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough, Writable } from 'node:stream'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createOmniAsr } from '../src/media/omni-asr.mjs'
import { createLocalDictation } from '../src/media/local-dictation.mjs'

async function fixture(t, { ready = true, fetchImpl, idleMs = 60000, startupMs = 1000 } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'omni-test-'))
  const wav = join(directory, 'input.wav'); await writeFile(wav, 'wav')
  const children = []
  const spawnImpl = (binary, args, options) => {
    assert.equal(args[args.indexOf('--host') + 1], '127.0.0.1')
    assert.ok(args.includes('--supervised')); assert.deepEqual(options.stdio, ['pipe', 'pipe', 'pipe'])
    const child = new EventEmitter()
    child.stdout = new PassThrough(); child.stderr = new PassThrough()
    child.stdin = new Writable({ write(chunk, _encoding, callback) { child.commands = (child.commands || '') + chunk; callback() }, final(callback) { setImmediate(() => child.emit('close', 0)); callback() } })
    child.kill = () => setImmediate(() => child.emit('close', 9))
    children.push(child)
    if (ready) setImmediate(() => child.stdout.write('{"event":"ready","port":12345}\n'))
    return child
  }
  const runtime = createOmniAsr({ spawnImpl, idleMs, startupMs, fetchImpl: fetchImpl || (async (_url, options) => {
    assert.equal(options.body.get('audio_layout'), 'voxt_swift')
    assert.equal(options.body.get('prompt'), 'MLX')
    return Response.json({ text: '使用 MLX，不要删除 3.5。' })
  }) })
  t.after(async () => { await runtime.close(); await rm(directory, { recursive: true, force: true }) })
  return { runtime, children, input: { wav, config: { binary: '/fake/server', model: '/fake/model' }, prompt: 'MLX' } }
}

test('native decoder reuses process, sends multipart context, and shuts down cleanly', async t => {
  const { runtime, children, input } = await fixture(t)
  assert.equal(await runtime.transcribe(input), '使用 MLX，不要删除 3.5。')
  await runtime.transcribe(input)
  assert.equal(children.length, 1)
  await runtime.close()
  assert.match(children[0].commands, /shutdown/)
  await assert.rejects(runtime.transcribe(input), /已关闭/)
})

test('cancel during native startup terminates the process and allows retry', async t => {
  const { runtime, children, input } = await fixture(t, { ready: false })
  const controller = new AbortController()
  const pending = runtime.transcribe({ ...input, signal: controller.signal })
  await new Promise(resolve => setImmediate(resolve))
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.match(children[0].commands, /shutdown/)
  const retry = runtime.transcribe(input)
  await new Promise(resolve => setImmediate(resolve))
  children[1].stdout.write('{"event":"ready","port":12345}\n')
  await retry
})

test('native startup timeout and server errors release the process', async t => {
  const first = await fixture(t, { ready: false, startupMs: 10 })
  await assert.rejects(first.runtime.transcribe(first.input), /启动超时/)
  assert.match(first.children[0].commands, /shutdown/)
  const second = await fixture(t, { fetchImpl: async () => new Response('error', { status: 500 }) })
  await assert.rejects(second.runtime.transcribe(second.input), /500/)
  assert.match(second.children[0].commands, /shutdown/)
})

test('idle decoder unloads and a crashed process restarts on demand', async t => {
  const { runtime, children, input } = await fixture(t, { idleMs: 10 })
  await runtime.transcribe(input)
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.match(children[0].commands, /shutdown/)
  await runtime.transcribe(input)
  children[1].emit('close', 1)
  await runtime.transcribe(input)
  assert.equal(children.length, 3)
})

test('cancel during HTTP inference aborts request and retires native decoder', async t => {
  let entered
  const reached = new Promise(resolve => { entered = resolve })
  const { runtime, children, input } = await fixture(t, { fetchImpl: async (_url, { signal }) => {
    entered()
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  } })
  const controller = new AbortController()
  const pending = runtime.transcribe({ ...input, signal: controller.signal })
  await reached; controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.match(children[0].commands, /shutdown/)
})

test('dictation automatically selects native ASR and raw mode excludes glossary', async t => {
  let input, closed = false
  const omni = { locate: async () => ({ model: '/native/model', binary: '/native/server' }), transcribe: async value => { input = value; return '用 m l x，不要删除 3.5。' }, close: async () => { closed = true } }
  const runtime = createLocalDictation({ env: {}, omni, run: async (binary, args) => {
    assert.equal(binary, 'ffmpeg'); if (args[0] !== '-version') await writeFile(args.at(-1), 'wav')
  }, fetchImpl: async () => Response.json({ models: [] }) })
  t.after(() => runtime.close())
  const status = await runtime.status(); assert.equal(status.provider, 'omni'); assert.equal(status.ready, true)
  const request = { bytes: Buffer.from('audio'), filename: 'clip.wav', glossary: 'MLX = m l x' }
  const result = await runtime.transcribe(request)
  assert.equal(result.asrProvider, 'omni'); assert.equal(result.text, '用 MLX，不要删除 3.5。'); assert.equal(input.prompt, 'MLX（m l x）')
  const raw = await runtime.transcribe({ ...request, mode: 'raw' })
  assert.equal(input.prompt, ''); assert.equal(raw.text, raw.raw)
  await runtime.close(); assert.equal(closed, true)
})

test('explicit native selection never silently falls back when unavailable', async () => {
  const runtime = createLocalDictation({ env: { DICTATION_ASR_PROVIDER: 'omni' }, omni: { locate: async () => null, close: async () => {} }, fetchImpl: async () => Response.json({ models: [] }) })
  const status = await runtime.status(); assert.equal(status.ready, false); assert.equal(status.provider, 'omni')
  await assert.rejects(runtime.transcribe({ bytes: Buffer.from('audio'), filename: 'clip.wav' }), /未找到/)
  await runtime.close()
})
