import assert from 'node:assert/strict'
import test from 'node:test'
import { CASCADE_STABLE_STT, DICTATION_STABLE_ASR } from '../../shared/transcription-stability.mjs'
import { OMNI_MODEL } from '../src/media/omni-asr.mjs'
import {
  DEFAULT_CASCADE_DASHSCOPE_WS_URL,
  DEFAULT_R2T2_ASR_URL,
  resolveCascadeConfig,
  resolveCascadeDashScopeWsUrl,
} from '../src/core/config.mjs'

test('cascade TTS uses the DashScope inference WebSocket, not the S2S realtime endpoint', () => {
  assert.equal(resolveCascadeDashScopeWsUrl({}), DEFAULT_CASCADE_DASHSCOPE_WS_URL)
  assert.equal(
    resolveCascadeDashScopeWsUrl({ CASCADE_DASHSCOPE_WS_URL: 'wss://tts.example/ws' }),
    'wss://tts.example/ws',
  )
  assert.equal(resolveCascadeConfig({}).dashscopeWsUrl, DEFAULT_CASCADE_DASHSCOPE_WS_URL)
})

test('cascade defaults use Bailian services with the shared DashScope key', () => {
  const cascade = resolveCascadeConfig({ DASHSCOPE_API_KEY: 'shared-key' })
  assert.equal(cascade.stt.provider, 'dashscope')
  assert.equal(cascade.stt.model, CASCADE_STABLE_STT)
  assert.equal(OMNI_MODEL, DICTATION_STABLE_ASR)
  assert.equal(cascade.stt.apiKey, 'shared-key')
  assert.equal(cascade.llm.baseUrl, 'https://dashscope.aliyuncs.com/compatible-mode/v1')
  assert.equal(cascade.llm.model, 'qwen-flash')
  assert.equal(cascade.llm.apiKey, 'shared-key')
  assert.equal(cascade.tts.provider, 'dashscope')
  assert.equal(cascade.tts.model, 'qwen-audio-3.0-tts-flash')
  assert.equal(cascade.tts.voice, 'longanhuan_v3.6')
  assert.equal(cascade.tts.apiKey, 'shared-key')
  // The Gateway protocol fixes downstream audio at 24 kHz PCM16.
  assert.equal(cascade.tts.sampleRate, 24000)
})

test('each cascade stage accepts its own key, model and provider override', () => {
  const cascade = resolveCascadeConfig({
    DASHSCOPE_API_KEY: 'shared-key',
    CASCADE_STT_PROVIDER: 'Custom',
    CASCADE_STT_MODEL: 'other-stt',
    CASCADE_STT_API_KEY: 'stt-key',
    CASCADE_LLM_BASE_URL: 'https://llm.example.com/v1/',
    CASCADE_LLM_MODEL: 'other-llm',
    CASCADE_LLM_API_KEY: 'llm-key',
    CASCADE_LLM_MAX_TOKENS: '800',
    CASCADE_TTS_PROVIDER: 'custom',
    CASCADE_TTS_MODEL: 'other-tts',
    CASCADE_TTS_VOICE_ID: 'my-cloned-voice',
    CASCADE_TTS_API_KEY: 'tts-key',
  })
  assert.equal(cascade.stt.provider, 'custom')
  assert.equal(cascade.stt.model, 'other-stt')
  assert.equal(cascade.stt.apiKey, 'stt-key')
  assert.equal(cascade.llm.baseUrl, 'https://llm.example.com/v1')
  assert.equal(cascade.llm.model, 'other-llm')
  assert.equal(cascade.llm.apiKey, 'llm-key')
  assert.equal(cascade.llm.maxTokens, 800)
  assert.equal(cascade.tts.provider, 'custom')
  assert.equal(cascade.tts.model, 'other-tts')
  assert.equal(cascade.tts.voice, 'my-cloned-voice')
  assert.equal(cascade.tts.apiKey, 'tts-key')
})

test('voice swap only needs CASCADE_TTS_VOICE_ID', () => {
  const cascade = resolveCascadeConfig({
    DASHSCOPE_API_KEY: 'shared-key',
    CASCADE_TTS_VOICE_ID: 'qwen-audio-3.0-tts-flash-fenggetts-x',
  })
  assert.equal(cascade.tts.voice, 'qwen-audio-3.0-tts-flash-fenggetts-x')
  assert.equal(cascade.tts.provider, 'dashscope')
  assert.equal(cascade.tts.model, 'qwen-audio-3.0-tts-flash')
})

test('legacy CASCADE_TTS_VOICE is honoured when the ID form is absent', () => {
  const cascade = resolveCascadeConfig({ CASCADE_TTS_VOICE: 'legacy-voice' })
  assert.equal(cascade.tts.voice, 'legacy-voice')
})

test('the realtime override key also feeds cascade stages', () => {
  const cascade = resolveCascadeConfig({
    QWEN_AUDIO_REALTIME_API_KEY: 'realtime-key',
  })
  assert.equal(cascade.stt.apiKey, 'realtime-key')
  assert.equal(cascade.llm.apiKey, 'realtime-key')
  assert.equal(cascade.tts.apiKey, 'realtime-key')
})

test('vad settings are numeric, clamped and default sensibly', () => {
  const defaults = resolveCascadeConfig({})
  assert.equal(defaults.vad.threshold, 0.012)
  assert.equal(defaults.vad.minSpeechMs, 180)
  assert.equal(defaults.vad.silenceMs, 1100)
  assert.equal(defaults.vad.maxSpeechMs, 12000)
  const custom = resolveCascadeConfig({
    CASCADE_VAD_THRESHOLD: '0.03',
    CASCADE_VAD_MIN_SPEECH_MS: '120',
    CASCADE_VAD_SILENCE_MS: '90',
    CASCADE_VAD_MAX_SPEECH_MS: 'not-a-number',
  })
  assert.equal(custom.vad.threshold, 0.03)
  assert.equal(custom.vad.minSpeechMs, 120)
  // Below the safe floor: clamp instead of accepting a hair-trigger commit.
  assert.equal(custom.vad.silenceMs, 200)
  assert.equal(custom.vad.maxSpeechMs, 12000)
})

test('cascade service binds loopback with an ephemeral port by default', () => {
  const cascade = resolveCascadeConfig({})
  assert.equal(cascade.host, '127.0.0.1')
  assert.equal(cascade.port, 0)
  assert.equal(
    resolveCascadeConfig({ CASCADE_PORT: '3202' }).port,
    3202,
  )
})

test('turn context stays disabled unless a provider is explicitly configured', () => {
  const defaults = resolveCascadeConfig({})
  assert.equal(defaults.turnContext.provider, 'none')
  const custom = resolveCascadeConfig({
    CASCADE_TURN_CONTEXT_PROVIDER: 'VoiceMem',
    CASCADE_TURN_CONTEXT_URL: 'http://127.0.0.1:8765/',
    CASCADE_TURN_CONTEXT_API_KEY: 'turn-key',
    CASCADE_TURN_CONTEXT_MIN_CHARS: '10',
    CASCADE_TURN_CONTEXT_DEADLINE_MS: '180',
  })
  assert.equal(custom.turnContext.provider, 'voicemem')
  assert.equal(custom.turnContext.url, 'http://127.0.0.1:8765')
  assert.equal(custom.turnContext.apiKey, 'turn-key')
  assert.equal(custom.turnContext.minChars, 10)
  assert.equal(custom.turnContext.deadlineMs, 180)
})

test('R2T2 is an optional streaming sidecar and does not inherit the DashScope key', () => {
  const defaults = resolveCascadeConfig({ DASHSCOPE_API_KEY: 'shared-key' })
  assert.equal(defaults.stt.provider, 'dashscope')
  assert.equal(defaults.stt.url, '')
  const r2t2 = resolveCascadeConfig({
    DASHSCOPE_API_KEY: 'shared-key',
    CASCADE_STT_PROVIDER: 'r2t2',
    CASCADE_STT_CONTEXT: '发送,先别发送',
  })
  assert.equal(r2t2.stt.provider, 'r2t2')
  assert.equal(r2t2.stt.model, 'netease-youdao/Confucius4-R2T2')
  assert.equal(r2t2.stt.url, DEFAULT_R2T2_ASR_URL)
  assert.equal(r2t2.stt.apiKey, '')
  assert.equal(r2t2.stt.language, 'Chinese')
  assert.equal(r2t2.stt.context, '发送,先别发送')
  const keyed = resolveCascadeConfig({
    CASCADE_STT_PROVIDER: 'R2T2',
    R2T2_SECRET_KEY: 'sidecar-secret',
    R2T2_ASR_URL: 'ws://gpu.local:8272/asr_stream_api_v1',
    CASCADE_STT_LANGUAGE: 'English',
  })
  assert.equal(keyed.stt.apiKey, 'sidecar-secret')
  assert.equal(keyed.stt.url, 'ws://gpu.local:8272/asr_stream_api_v1')
  assert.equal(keyed.stt.language, 'English')
})

test('local neural VAD has independent probability threshold and explicit fallback selection', () => {
  const vad = resolveCascadeConfig({ CASCADE_VAD_PROVIDER: 'silero', CASCADE_VAD_MODEL_PATH: '/tmp/test.onnx', CASCADE_VAD_SPEECH_THRESHOLD: '0.7' }).vad
  assert.equal(vad.provider, 'silero')
  assert.equal(vad.modelPath, '/tmp/test.onnx')
  assert.equal(vad.speechThreshold, 0.7)
  assert.equal(vad.threshold, 0.012)
  assert.equal(resolveCascadeConfig({ CASCADE_VAD_PROVIDER: 'energy' }).vad.provider, 'energy')
  assert.equal(resolveCascadeConfig({}).vad.provider, 'auto')
})

test('Smart Turn defaults to local auto and clamps semantic timing separately from VAD', () => {
  const defaults = resolveCascadeConfig({})
  assert.equal(defaults.turnDetection.provider, 'auto')
  assert.equal(defaults.turnDetection.threshold, 0.5)
  const config = resolveCascadeConfig({ CASCADE_TURN_DETECTION: 'off', CASCADE_SMART_TURN_THRESHOLD: '5', CASCADE_SMART_TURN_TIMEOUT_MS: '-1', CASCADE_SMART_TURN_MAX_WAIT_MS: '90000' })
  assert.equal(config.turnDetection.provider, 'off')
  assert.equal(config.turnDetection.threshold, 0.99)
  assert.equal(config.turnDetection.timeoutMs, 100)
  assert.equal(config.turnDetection.maxWaitMs, 5000)
})
