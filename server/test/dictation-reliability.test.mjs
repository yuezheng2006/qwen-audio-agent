import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, access } from 'node:fs/promises'
import { createLocalDictation } from '../src/media/local-dictation.mjs'
import { appendDictationSilence } from '../src/media/dictation-audio.mjs'
import { parseDictationTerms, dictationAsrContext, correctDictationTerms } from '../../shared/dictation-terms.mjs'
import { wav } from './fixtures/pcm-wav.mjs'

test('ASR context preserves readings within a budget without truncating correction dictionary', () => {
  const terms = parseDictationTerms('MLX = M L X\nQwen = 千问, 通义千问')
  assert.equal(dictationAsrContext(terms), 'MLX（M L X）；Qwen（千问、通义千问）')
  const many = parseDictationTerms(Array.from({ length: 32 }, (_, i) => `Term${i} = ${'读法'.repeat(25)}${i}`).join('\n'))
  const prompt = dictationAsrContext(many)
  assert.ok(prompt.length <= 1000)
  assert.ok(prompt.endsWith('）'))
  assert.equal(correctDictationTerms(many.at(-1).aliases[1], many).text, 'Term31')
})

test('tail silence keeps all PCM, rejects silence, stereo and malformed WAV', () => {
  const source = wav(0.01)
  const padded = appendDictationSilence(source)
  assert.equal(padded.length, source.length + 8000)
  assert.equal(padded.readUInt32LE(4), padded.length - 8)
  assert.equal(padded.readUInt32LE(40), padded.length - 44)
  assert.deepEqual(padded.subarray(44, source.length), source.subarray(44))
  assert.ok(padded.subarray(source.length).every(byte => byte === 0))
  assert.equal(appendDictationSilence(wav(0)), null)
  assert.equal(appendDictationSilence(wav(0.01, 2)), null)
  assert.equal(appendDictationSilence(source.subarray(0, 60)), null)
})

test('empty recognition retries once with silence, reuses context and removes both audio files', async () => {
  const paths = [], prompts = []
  const runtime = createLocalDictation({
    env: {},
    omni: {
      locate: async () => ({ model: '/fixture', binary: '/fixture' }),
      transcribe: async ({ wav: path, prompt }) => {
        paths.push(path); prompts.push(prompt)
        const data = await readFile(path)
        assert.equal(data.length, wav(0.01).length + (paths.length === 2 ? 8000 : 0))
        return paths.length === 1 ? '' : '使用 M L X'
      },
    },
    run: async (_command, args) => writeFile(args.at(-1), wav(0.01)),
  })
  const result = await runtime.transcribe({ bytes: Buffer.from('fixture'), filename: 'test.wav', glossary: 'MLX = M L X' })
  assert.equal(result.text, '使用 MLX')
  assert.equal(result.asrRetried, true)
  assert.deepEqual(prompts, ['MLX（M L X）', 'MLX（M L X）'])
  for (const path of paths) await assert.rejects(access(path))
})

test('persistent empty result is bounded; cancellation rejects late ASR output without retry', async () => {
  let calls = 0, controller
  const runtime = createLocalDictation({ env: {}, omni: {
    locate: async () => ({ model: '/fixture' }),
    transcribe: async () => { calls++; controller?.abort(); return '' },
  }, run: async (_command, args) => writeFile(args.at(-1), wav(0.01)) })
  const input = { bytes: Buffer.from('fixture'), filename: 'test.wav' }
  assert.equal((await runtime.transcribe(input)).text, '')
  assert.equal(calls, 2)
  controller = new AbortController()
  await assert.rejects(runtime.transcribe({ ...input, signal: controller.signal }), { name: 'AbortError' })
  assert.equal(calls, 3)
})
