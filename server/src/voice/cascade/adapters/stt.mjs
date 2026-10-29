import { DashScopeTask } from './dashscope-ws.mjs'
import { createPluginHost } from '../../../plugins/host.mjs'
import { createFasterWhisperPlugin } from '../../../plugins/builtin/faster-whisper.mjs'
import {
  fireRedAsrPlugin,
  hojoAsrPlugin,
  mingAsrPlugin,
} from '../../../plugins/builtin/local-http-asr.mjs'
import { createR2t2Plugin } from '../../../plugins/builtin/r2t2.mjs'
import { createStreamingTranscriptionAdapter } from './audio-adapter.mjs'
import { isQwenAudio31HttpAsr } from '../../../../../shared/qwen-audio-3.1.mjs'

export const STT_CAPABILITIES = Object.freeze({
  dashscope: { languages: ['zh', 'en'], dialects: ['普通话'], stream: true },
  'faster-whisper': { languages: ['多语言'], stream: false, longform: true },
  firered: { languages: ['zh', 'en'], stream: false, longform: true },
  hojo: { languages: ['zh', 'en'], stream: false },
  ming: {
    languages: ['zh', 'en'],
    dialects: ['粤语', '闽南语', '上海话', '川渝话', '中文方言'],
    stream: false,
    longform: true,
    contextAsr: true,
  },
  r2t2: { languages: ['zh', 'en'], stream: true, stablePrefix: true },
})

// Streaming STT adapter contract: one recognizer per utterance.
//
//   const recognizer = createRecognizer(config, {
//     onPartial(text),        // cumulative partial transcript
//   })
//   await recognizer.start()
//   recognizer.sendAudio(pcm16Buffer)
//   const finalText = await recognizer.finish()
//   recognizer.abort()
//
// Register additional providers in STT_PROVIDERS to swap vendors without
// touching the cascade session.

class DashScopeRecognizer {
  constructor(cascadeConfig, { onPartial, languageHints } = {}) {
    const { stt, dashscopeWsUrl } = cascadeConfig
    this.onPartial = onPartial
    this.sentences = []
    this.partial = ''
    this.finalResolvers = []
    this.failure = null
    const hints = [...new Set((Array.isArray(languageHints) ? languageHints : [])
      .map(item => String(item || '').trim())
      .filter(Boolean))]
    this.task = new DashScopeTask({
      url: dashscopeWsUrl,
      apiKey: stt.apiKey,
      taskGroup: 'audio',
      task: 'asr',
      function: 'recognition',
      model: stt.model,
      parameters: {
        format: 'pcm',
        sample_rate: 16000,
        ...(hints.length ? { language_hints: hints } : {}),
      },
      onResult: payload => this.handleResult(payload),
      onError: error => this.handleError(error),
      onFinished: () => this.resolveFinal(),
    })
  }

  handleResult(payload) {
    const sentence = payload.output?.sentence
    if (!sentence) return
    const text = String(sentence.text || '')
    if (sentence.end_time != null) {
      this.sentences.push(text)
      this.partial = ''
    } else {
      this.partial = text
    }
    this.onPartial?.(this.transcript())
  }

  transcript() {
    return [...this.sentences, this.partial].join('').trim()
  }

  handleError(error) {
    this.failure = this.failure || error
    this.resolveFinal()
  }

  resolveFinal() {
    while (this.finalResolvers.length) {
      this.finalResolvers.shift()?.()
    }
  }

  async start() {
    if (isQwenAudio31HttpAsr(this.task.model)) {
      throw new Error(`${this.task.model} 是 HTTP 文件转写，不能替换级联 WebSocket ASR`)
    }
    return this.task.connect()
  }

  sendAudio(buffer) {
    // DashScope's duplex ASR expects short PCM frames. Sending a whole
    // recording as one WebSocket frame can make the task close before the
    // final result arrives (especially for downloaded video clips).
    const frameBytes = 3_200 // 100 ms of 16 kHz mono PCM16
    for (let offset = 0; offset < buffer.length; offset += frameBytes) {
      this.task.sendAudio(buffer.subarray(offset, Math.min(offset + frameBytes, buffer.length)))
    }
  }

  async finish({ timeoutMs = 5000 } = {}) {
    if (!this.task.finished && !this.failure) {
      const wait = new Promise(resolve => {
        this.finalResolvers.push(resolve)
        const timer = setTimeout(resolve, timeoutMs)
        timer.unref?.()
      })
      this.task.finishTask()
      await wait
    }
    if (this.failure && !this.transcript()) throw this.failure
    return this.transcript()
  }

  abort() {
    this.task.close()
  }
}

export const STT_PROVIDERS = {
  dashscope: (cascadeConfig, handlers) => (
    new DashScopeRecognizer(cascadeConfig, handlers)
  ),
}

export function registerSttProvider(id, factory) {
  const key = String(id || '').trim().toLowerCase()
  if (!key) throw new Error('STT provider id is required')
  if (typeof factory !== 'function') throw new Error(`STT provider ${key} factory is required`)
  if (STT_PROVIDERS[key]) throw new Error(`STT provider ${key} 已经注册`)
  STT_PROVIDERS[key] = factory
  return factory
}

const sttPluginHost = createPluginHost({
  context: { registerSttProvider },
})
sttPluginHost.register(createFasterWhisperPlugin())
sttPluginHost.register(fireRedAsrPlugin)
sttPluginHost.register(hojoAsrPlugin)
sttPluginHost.register(mingAsrPlugin)
sttPluginHost.register(createR2t2Plugin())
void sttPluginHost.activate('qwaudio.stt.faster-whisper')
void sttPluginHost.activate('qwaudio.stt.firered')
void sttPluginHost.activate('qwaudio.stt.hojo')
void sttPluginHost.activate('qwaudio.stt.ming')
void sttPluginHost.activate('qwaudio.stt.r2t2')

export function createRecognizer(cascadeConfig, handlers) {
  const factory = STT_PROVIDERS[cascadeConfig.stt.provider]
  if (!factory) {
    throw new Error(`不支持的级联 STT 供应商：${cascadeConfig.stt.provider}`)
  }
  return factory(cascadeConfig, handlers)
}

function isLoopbackSttUrl(raw) {
  try {
    const url = new URL(raw)
    return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  } catch {
    return false
  }
}

export function createSttAudioAdapter(cascadeConfig) {
  const key = String(cascadeConfig?.stt?.provider || '').trim().toLowerCase()
  const factory = STT_PROVIDERS[key]
  if (!factory) throw new Error(`不支持的级联 STT 供应商：${cascadeConfig?.stt?.provider}`)
  return createStreamingTranscriptionAdapter({
    id: `stt-${key}`,
    capabilities: STT_CAPABILITIES[key] || {},
    sampleRate: cascadeConfig.stt.sampleRate || 16000,
    create: handlers => factory(cascadeConfig, handlers),
    check: async () => {
      if (key === 'dashscope' && !cascadeConfig.stt.apiKey) {
        return { status: 'missing', detail: '缺少 STT API Key' }
      }
      if (key === 'r2t2' && !cascadeConfig.stt.url) {
        return { status: 'missing', detail: '缺少 R2T2 WebSocket 地址' }
      }
      return { status: 'unverified', detail: '识别服务配置待运行时验证' }
    },
    provenance: () => ({
      provider: key,
      runtime: key === 'dashscope'
        ? 'cloud'
        : key === 'r2t2' && !isLoopbackSttUrl(cascadeConfig.stt.url)
          ? 'remote'
          : 'local-or-sidecar',
    }),
  })
}
