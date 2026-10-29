import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveCascadeConfig } from '../src/core/config.mjs'
import { createRecognizer } from '../src/voice/cascade/adapters/stt.mjs'
import { createSynthesizer } from '../src/voice/cascade/adapters/tts.mjs'
import {
  QwenAudio31FlashSynthesizer,
  QwenAudio31NextSynthesizer,
  transcribeQwenAudio31File,
  transcribeQwenAudio31Flash,
} from '../src/voice/dashscope-audio-http.mjs'

test('dashscope cascade keeps 3.0 defaults and accepts 3.1 aliases', () => {
  const current = resolveCascadeConfig({})
  assert.equal(current.stt.model, 'qwen-audio-3.0-asr-flash-streaming')
  assert.equal(current.tts.model, 'qwen-audio-3.0-tts-flash')

  const next = resolveCascadeConfig({
    CASCADE_STT_MODEL: '3.1-streaming',
    CASCADE_TTS_MODEL: '3.1-next',
    DASHSCOPE_WORKSPACE_ID: 'ws_demo',
    DASHSCOPE_API_KEY: 'dash-key',
  })
  assert.equal(next.stt.model, 'qwen-audio-3.1-asr-flash-streaming')
  assert.equal(next.tts.model, 'qwen-audio-3.1-tts-next')
  assert.equal(next.dashscopeWorkspaceId, 'ws_demo')
})

test('http-only asr models are refused by the cascade websocket recognizer', async () => {
  const recognizer = createRecognizer({
    stt: { provider: 'dashscope', model: 'qwen-audio-3.1-asr-flash-filetrans', apiKey: 'k' },
    dashscopeWsUrl: 'wss://example.invalid/ws',
  }, { onPartial() {} })
  await assert.rejects(() => recognizer.start(), /HTTP 文件转写/)
})

test('qwen-audio-3.1-tts-flash posts the documented speech synthesizer body', async () => {
  const calls = []
  const chunks = []
  const synthesizer = createSynthesizer({
    dashscopeWorkspaceId: 'ws_demo',
    dashscopeRegion: 'cn-beijing',
    tts: {
      provider: 'dashscope',
      model: 'qwen-audio-3.1-tts-flash',
      voice: 'longanhuan_v3.1',
      apiKey: 'dash-key',
      sampleRate: 24000,
      speed: 1.2,
    },
  }, { onAudio: buffer => chunks.push(buffer) })
  assert.ok(synthesizer instanceof QwenAudio31FlashSynthesizer)
  await synthesizer.start()
  synthesizer.sendText('明天见。')
  synthesizer.fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), body: JSON.parse(options.body), headers: options.headers })
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'text/event-stream' },
      text: async () => 'data: {"output":{"audio":{"data":"AQIDBA=="}}}\n\n',
    }
  }
  await synthesizer.finish()
  assert.equal(calls.length, 1)
  assert.equal(
    calls[0].url,
    'https://ws_demo.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer',
  )
  assert.equal(calls[0].body.model, 'qwen-audio-3.1-tts-flash')
  assert.equal(calls[0].body.input.text, '明天见。')
  assert.equal(calls[0].body.input.voice, 'longanhuan_v3.1')
  assert.equal(calls[0].body.input.rate, 1.2)
  assert.equal(calls[0].body.input.format, 'pcm')
  assert.deepEqual([...chunks[0]], [1, 2, 3, 4])
})

test('tts-next downloads the returned audio url and does not send voice', async () => {
  const calls = []
  const synthesizer = new QwenAudio31NextSynthesizer({
    dashscopeWorkspaceId: 'ws_demo',
    tts: { apiKey: 'dash-key', sampleRate: 48000 },
  }, {
    onAudio() {},
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), body: options.body ? JSON.parse(options.body) : null })
      if (String(url).endsWith('/SpeechSynthesizer')) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ output: { audio: { url: 'https://audio.example/out.pcm' } } }),
          json: async () => ({ output: { audio: { url: 'https://audio.example/out.pcm' } } }),
        }
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/octet-stream' },
        arrayBuffer: async () => Uint8Array.from([9, 8]).buffer,
      }
    },
  })
  await synthesizer.start()
  synthesizer.sendText('@voice1 says hello')
  await synthesizer.finish()
  assert.equal(calls[0].body.model, 'qwen-audio-3.1-tts-next')
  assert.equal(calls[0].body.input.text_prompt, '@voice1 says hello')
  assert.equal(calls[0].body.input.voice, undefined)
  assert.equal(calls[0].body.input.sample_rate, 48000)
  assert.equal(calls[0].body.input.channels, 2)
  assert.equal(calls[1].url, 'https://audio.example/out.pcm')
})

test('short asr flash and filetrans follow the published http contracts', async () => {
  const flashCalls = []
  const flash = await transcribeQwenAudio31Flash({
    apiKey: 'dash-key',
    workspaceId: 'ws_demo',
    audioUrl: 'https://audio.example/short.wav',
    diarization: true,
    fetchImpl: async (url, options) => {
      flashCalls.push({ url: String(url), body: JSON.parse(options.body) })
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ output: { text: '你好' } }),
      }
    },
  })
  assert.equal(flash.text, '你好')
  assert.match(flashCalls[0].url, /multimodal-generation\/generation$/)
  assert.equal(flashCalls[0].body.model, 'qwen-audio-3.1-asr-flash')
  assert.equal(flashCalls[0].body.parameters.speaker_diarization_enabled, true)

  const fileCalls = []
  const file = await transcribeQwenAudio31File({
    apiKey: 'dash-key',
    workspaceId: 'ws_demo',
    fileUrl: 'https://audio.example/long.wav',
    diarization: true,
    speakerCount: 2,
    sleepImpl: async () => {},
    fetchImpl: async (url, options = {}) => {
      fileCalls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null })
      if (String(url).endsWith('/transcription')) {
        return {
          ok: true,
          text: async () => JSON.stringify({ output: { task_id: 'task-1', task_status: 'PENDING' } }),
        }
      }
      if (String(url).endsWith('/tasks/task-1')) {
        return {
          ok: true,
          text: async () => JSON.stringify({
            output: {
              task_status: 'SUCCEEDED',
              results: [{ subtask_status: 'SUCCEEDED', transcription_url: 'https://audio.example/result.json' }],
            },
          }),
        }
      }
      return {
        ok: true,
        text: async () => JSON.stringify({
          transcripts: [{ sentences: [{ text: '你好', begin_time: 0, end_time: 400, speaker_id: 0 }] }],
        }),
      }
    },
  })
  assert.equal(fileCalls[0].body.model, 'qwen-audio-3.1-asr-flash-filetrans')
  assert.equal(fileCalls[0].body.parameters.diarization_enabled, true)
  assert.equal(fileCalls[0].body.parameters.speaker_count, 2)
  assert.equal(file.sentences[0].speakerId, 0)
  assert.equal(file.text, '你好')
})
