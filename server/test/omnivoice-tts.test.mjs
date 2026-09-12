import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOmniVoiceArgs, OmniVoiceSynthesizer } from '../src/voice/cascade/adapters/omnivoice-tts.mjs'

test('OmniVoice CLI args preserve Chinese text, clone prompt and output format', () => {
  const args = buildOmniVoiceArgs({
    tts: {
      model: 'k2-fsa/OmniVoice',
      voice: 'voice.wav',
      refText: '这是参考音频。',
      instruction: 'male, Sichuan accent',
      sampleRate: 24000,
    },
  }, { text: '你好，今天过得怎么样？', output: '/tmp/out.wav' })
  assert.deepEqual(args, [
    '--model', 'k2-fsa/OmniVoice',
    '--text', '你好，今天过得怎么样？',
    '--ref_audio', 'voice.wav',
    '--ref_text', '这是参考音频。',
    '--instruct', 'male, Sichuan accent',
    '--output', '/tmp/out.wav',
  ])
})

test('OmniVoice synthesizer emits PCM16 and can be aborted before delivery', async () => {
  const delivered = []
  let calls = 0
  const synth = new OmniVoiceSynthesizer({ tts: { model: 'model', voice: 'ref.wav', refText: '参考' } }, {
    onAudio: chunk => delivered.push(chunk),
    runCommand: async (_bin, args) => {
      calls += 1
      assert.equal(args.at(-1), '/tmp/omnivoice-test.wav')
    },
    outputPath: '/tmp/omnivoice-test.wav',
    readFile: async () => Buffer.from('RIFF' + 'x'.repeat(40)),
    unlink: async () => {},
    wavToPcm: wav => wav.subarray(4),
  })
  synth.sendText('第一句。')
  synth.sendText('第二句。')
  await synth.finish()
  assert.equal(calls, 1)
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].toString(), 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')

  const aborted = new OmniVoiceSynthesizer({ tts: {} }, { onAudio: () => { throw new Error('must not deliver') }, runCommand: async () => { throw new Error('must not run') } })
  aborted.sendText('不会发送')
  aborted.abort()
  await aborted.finish()
})
