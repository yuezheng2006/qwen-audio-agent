import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, access, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLocalDictation } from '../src/media/local-dictation.mjs'
import { parseDictationTerms, correctDictationTerms } from '../../shared/dictation-terms.mjs'

async function fixture(t, { fetchImpl, hold, transcript = '用 m l x 运行 qwen 3，不能删除文件。' } = {}) {
  const model = await mkdtemp(join(tmpdir(), 'dictation-model-test-'))
  await writeFile(join(model, 'config.json'), '{}')
  await writeFile(join(model, 'weights.safetensors'), 'fixture')
  t.after(() => rm(model, { recursive: true, force: true }))
  const calls = []
  const run = async (command, args, options) => {
    calls.push({ command, args, options })
    if (command === 'ffmpeg') { if (hold) await hold; await writeFile(args.at(-1), Buffer.alloc(100)) }
    else {
      assert.equal(options.env.HF_HUB_OFFLINE, '1')
      assert.equal(options.env.TRANSFORMERS_OFFLINE, '1')
      await writeFile(join(args[args.indexOf('--output-dir') + 1], 'result.json'), JSON.stringify({ text: transcript }))
    }
  }
  const runtime = createLocalDictation({ env: { DICTATION_ASR_MODEL_PATH: model }, run, fetchImpl: fetchImpl || (async () => { throw new Error('本地模型不可用') }) })
  const input = { bytes: Buffer.from('audio'), filename: 'clip.wav', glossary: 'MLX = m l x\nQwen = qwen', mode: 'terms' }
  return { runtime, input, calls }
}

test('dictionary handles exact aliases once, respects ASCII word boundaries and preserves numbers/negation', () => {
  const terms = parseDictationTerms('MLX = m l x\nRAG = r a g')
  const result = correctDictationTerms('不要改 3.5，m l x 和 RAG；fragment 不应修改。', terms)
  assert.equal(result.text, '不要改 3.5，MLX 和 RAG；fragment 不应修改。')
  assert.deepEqual(result.changes, [{ from: 'm l x', to: 'MLX' }])
  assert.throws(() => parseDictationTerms('A = alias\nB = alias'), /冲突/)
  assert.throws(() => parseDictationTerms('MLX = m'), /至少两个/)
})

test('offline ASR includes glossary prompt, returns original and removes temporary audio', async t => {
  const { runtime, input, calls } = await fixture(t)
  const result = await runtime.transcribe(input)
  assert.equal(result.raw, '用 m l x 运行 qwen 3，不能删除文件。')
  assert.equal(result.text, '用 MLX 运行 Qwen 3，不能删除文件。')
  assert.ok(calls[1].args.includes('--initial-prompt'))
  await assert.rejects(access(calls[0].args.at(-1)))
})

test('raw mode bypasses both glossary prompt and text changes', async t => {
  const { runtime, input, calls } = await fixture(t)
  const result = await runtime.transcribe({ ...input, mode: 'raw' })
  assert.equal(result.text, result.raw)
  assert.equal(calls[1].args.includes('--initial-prompt'), false)
})

test('polish failure, numeric alteration or omitted negation retains corrected text', async t => {
  for (const fetchImpl of [async () => { throw new Error('offline') }, async () => new Response(JSON.stringify({ message: { content: '运行 Qwen 4。' } })), async () => new Response(JSON.stringify({ message: { content: '运行 Qwen 3。' } })), async () => new Response(JSON.stringify({ message: { content: '。' } }))]) {
    const { runtime, input } = await fixture(t, { fetchImpl })
    const result = await runtime.transcribe({ ...input, mode: 'polish' })
    assert.equal(result.polished, false)
    assert.equal(result.text, result.corrected)
    assert.ok(result.warning)
  }
})

test('successful local polish uses fixed loopback, no tools, and preserves raw output', async t => {
  const { runtime, input } = await fixture(t, { fetchImpl: async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat')
    const body = JSON.parse(options.body)
    assert.equal(body.think, false)
    assert.equal(body.tools, undefined)
    return new Response(JSON.stringify({ message: { content: '使用 MLX 运行 Qwen 3，不能删除文件。' } }))
  } })
  const result = await runtime.transcribe({ ...input, mode: 'polish' })
  assert.equal(result.polished, true)
  assert.ok(result.raw.includes('m l x'))
})

test('concurrent inference is rejected and cancellation releases the local slot', async t => {
  let release
  const hold = new Promise(resolve => { release = resolve })
  const { runtime, input } = await fixture(t, { hold })
  const pending = runtime.transcribe(input)
  await assert.rejects(runtime.transcribe(input), error => error.status === 409)
  release(); await pending
  const controller = new AbortController(); controller.abort()
  await assert.rejects(runtime.transcribe({ ...input, signal: controller.signal }), { name: 'AbortError' })
  assert.ok((await runtime.transcribe(input)).text)
})

test('invalid audio and options are rejected before any executable is invoked', async t => {
  const { runtime, input, calls } = await fixture(t)
  await assert.rejects(runtime.transcribe({ ...input, filename: 'playlist.m3u' }), TypeError)
  await assert.rejects(runtime.transcribe({ ...input, mode: 'remote' }), TypeError)
  assert.equal(calls.length, 0)
})

test('cancelling an active decoder passes the signal and deletes staged audio', async t => {
  const model = await mkdtemp(join(tmpdir(), 'dictation-abort-test-'))
  await writeFile(join(model, 'config.json'), '{}'); await writeFile(join(model, 'weights.safetensors'), 'test')
  t.after(() => rm(model, { recursive: true, force: true }))
  let entered
  const started = new Promise(resolve => { entered = resolve })
  let staged
  const runtime = createLocalDictation({ env: { DICTATION_ASR_MODEL_PATH: model }, run: async (_command, args, options) => {
    staged = args[args.indexOf('-i') + 1]
    entered()
    await new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true }))
  } })
  const controller = new AbortController()
  const pending = runtime.transcribe({ bytes: Buffer.from('audio'), filename: 'clip.wav', signal: controller.signal })
  await started; controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await assert.rejects(access(staged))
})

test('digital silence guard ignores WAV metadata and retains the quietest nonzero signal', async () => {
  const { isDigitalSilenceWav } = await import('../src/media/local-dictation.mjs')
  const wav = Buffer.alloc(48)
  wav.write('RIFF'); wav.writeUInt32LE(40,4); wav.write('WAVE',8)
  wav.write('fmt ',12); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(16000,24); wav.writeUInt32LE(32000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34)
  wav.write('data',36); wav.writeUInt32LE(4,40)
  assert.equal(isDigitalSilenceWav(wav),true)
  wav.writeInt16LE(1,44)
  assert.equal(isDigitalSilenceWav(wav),false)
  assert.equal(isDigitalSilenceWav(Buffer.from('invalid')),false)
})
