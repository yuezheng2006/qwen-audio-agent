import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LocalAudioCppSynthesizer,
  pcm16FromWav,
} from '../src/voice/cascade/adapters/local-audiocpp-tts.mjs'

function pcm16Wav(pcm) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(24000, 24)
  header.writeUInt32LE(48000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

test('local audio.cpp cascade adapter combines text and delivers PCM16', async () => {
  const calls = []
  const chunks = []
  const pcm = Buffer.from([1, 2, 3, 4])
  const synth = new LocalAudioCppSynthesizer({
    tts: {
      model: 'qwen3-tts-customvoice-q8',
      voice: 'Serena',
      instruction: '温柔',
      sampleRate: 24000,
    },
    localModelRuntime: {
      async synthesize(input) {
        calls.push(input)
        return { audio: pcm16Wav(pcm), sampleRate: 24000 }
      },
    },
  }, { onAudio: chunk => chunks.push(chunk) })

  await synth.start()
  synth.sendText('第一句。')
  synth.sendText('第二句。')
  await synth.finish()

  assert.deepEqual(calls, [{
    modelId: 'qwen3-tts-customvoice-q8',
    text: '第一句。第二句。',
    speaker: 'Serena',
    instruction: '温柔',
  }])
  assert.deepEqual(chunks, [pcm])
})

test('local audio.cpp cascade adapter validates WAV shape', () => {
  assert.throws(() => pcm16FromWav(Buffer.from('not wav')), /WAV/)
})

test('local audio.cpp cascade adapter aborts the active generation', async () => {
  let aborted = false
  const synth = new LocalAudioCppSynthesizer({
    tts: { model: 'omnivoice-q8' },
    localModelRuntime: {
      synthesize(_input, { signal }) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true
            reject(signal.reason)
          }, { once: true })
        })
      },
    },
  })
  synth.sendText('等待取消')
  const pending = synth.finish()
  synth.abort()
  await assert.rejects(pending)
  assert.equal(aborted, true)
})
