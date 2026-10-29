import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createSynthesizer,
  listTtsProviders,
} from '../src/voice/cascade/adapters/tts.mjs'
import { VoiceBoxSynthesizer } from '../src/voice/cascade/adapters/voicebox-tts.mjs'
import { MacOsSaySynthesizer } from '../src/voice/cascade/adapters/macos-say-tts.mjs'
import { getCascadeTtsPlatformMetadata } from '../../shared/cascade-tts-plugins.mjs'

test('tts registry lists hosted and local TTS plugins', () => {
  assert.deepEqual(
    listTtsProviders().sort(),
    ['breeze', 'dashscope', 'firered', 'fish', 'gemini', 'listenhub', 'local-audiocpp', 'macos-say', 'ming', 'minimax', 'omnivoice', 'piper', 'voicebox'],
  )
})

test('tts providers expose platform runtime and data boundary metadata', () => {
  assert.deepEqual(getCascadeTtsPlatformMetadata('voicebox'), {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  })
  assert.deepEqual(getCascadeTtsPlatformMetadata('fish'), {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize'],
    runtime: 'remote',
    dataBoundary: 'remote-explicit',
  })
  assert.deepEqual(getCascadeTtsPlatformMetadata('omnivoice'), {
    platformApiVersion: '0.1',
    platformCapabilities: ['speech.synthesize', 'speech.voice-clone', 'speech.voice-design'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  })
  assert.deepEqual(getCascadeTtsPlatformMetadata('local-audiocpp'), {
    platformApiVersion: '0.1',
    platformCapabilities: [
      'speech.synthesize',
      'speech.voice-clone',
      'speech.voice-design',
      'model.install',
    ],
    runtime: 'local-managed',
    dataBoundary: 'local',
  })
  assert.equal(getCascadeTtsPlatformMetadata('unknown'), null)
})

test('voicebox synthesizer posts text and emits pcm', async () => {
  const audioChunks = []
  const calls = []
  const synthesizer = new VoiceBoxSynthesizer({
    tts: {
      voice: 'demo',
      sampleRate: 24000,
      voiceboxBaseUrl: 'http://voicebox.test',
    },
  }, {
    onAudio: buffer => audioChunks.push(buffer),
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), method: options.method || 'GET' })
      if (String(url).endsWith('/health')) {
        return { ok: true, headers: { get: () => '' } }
      }
      return {
        ok: true,
        headers: { get: () => 'application/octet-stream' },
        arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
      }
    },
  })
  await synthesizer.start()
  synthesizer.sendText('你好。')
  await synthesizer.finish()
  assert.ok(calls.some(call => call.url.includes('/speak')))
  assert.equal(audioChunks.length, 1)
  assert.equal(audioChunks[0].length, 4)
})

test('macOS system TTS adapter converts generated AIFF to PCM through injected commands', async () => {
  const calls = []
  const chunks = []
  const synthesizer = new MacOsSaySynthesizer({ tts: { voice: 'Ting-Ting', sampleRate: 24000 } }, {
    onAudio: chunk => chunks.push(chunk),
    runCommand: async (command, args, options) => {
      calls.push({ command, args })
      if (command === '/usr/bin/say') return { stdout: '' }
      assert.equal(options.encoding, 'buffer')
      return { stdout: Buffer.from([0xff, 0x80, 0x00, 0xfe]) }
    },
  })
  await synthesizer.start()
  synthesizer.sendText('你好。')
  await synthesizer.finish()
  assert.equal(calls[0].command, '/usr/bin/say')
  assert.equal(calls[1].args.at(-1), 'pipe:1')
  assert.deepEqual(chunks, [Buffer.from([0xff, 0x80, 0x00, 0xfe])])
})

test('voicebox synthesizer follows asynchronous generation to audio', async () => {
  const chunks = []
  let historyCalls = 0
  const wav = Buffer.alloc(44)
  wav.write('RIFF', 0); wav.write('WAVE', 8)
  const synthesizer = new VoiceBoxSynthesizer({
    tts: { voice: 'profile-1', sampleRate: 24000, voiceboxBaseUrl: 'http://voicebox.test' },
  }, {
    onAudio: buffer => chunks.push(buffer),
    wavToPcm: async () => Buffer.from([5, 6, 7, 8]),
    fetchImpl: async (url, options = {}) => {
      const value = String(url)
      if (value.endsWith('/health')) return { ok: true, headers: { get: () => '' } }
      if (value.endsWith('/speak')) return {
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ id: 'generation-1', status: 'generating' }),
      }
      if (value.includes('/history/')) {
        historyCalls += 1
        return { ok: true, json: async () => ({ status: historyCalls > 1 ? 'completed' : 'generating' }) }
      }
      if (value.includes('/audio/')) return {
        ok: true,
        arrayBuffer: async () => wav,
      }
      throw new Error(`unexpected request: ${value} ${options.method || 'GET'}`)
    },
  })
  await synthesizer.start()
  synthesizer.sendText('你好。')
  await synthesizer.finish()
  assert.equal(historyCalls, 2)
  assert.deepEqual([...chunks[0]], [5, 6, 7, 8])
})

test('createSynthesizer rejects unknown providers', () => {
  assert.throws(() => createSynthesizer({
    tts: { provider: 'cosyvoice' },
  }, {}), /不支持的级联 TTS/)
})

test('macOS automatic voice resolves the installed Chinese name instead of a stale alias', { skip: process.platform !== 'darwin' }, async () => {
  const synth = new MacOsSaySynthesizer({ tts: { voice: 'auto' } }, {
    runCommand: async () => ({ stdout: 'Samantha en_US # Hello\nTingting zh_CN # 你好\n' }),
  })
  await synth.start()
  assert.equal(synth.voice, 'Tingting')
  const unavailable = new MacOsSaySynthesizer({ tts: {} }, {
    runCommand: async () => ({ stdout: 'Samantha en_US # Hello\n' }),
  })
  await assert.rejects(unavailable.start(), /未安装中文系统音色/)
})
