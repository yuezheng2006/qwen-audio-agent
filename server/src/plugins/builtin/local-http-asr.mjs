import { definePluginManifest } from '../manifest.mjs'

function pcm16Wav(pcm, sampleRate = 16000, channels = 1) {
  const audio = Buffer.concat([Buffer.from(pcm)])
  const blockAlign = channels * 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + audio.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * blockAlign, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(audio.length, 40)
  return Buffer.concat([header, audio])
}

function stripLanguageTabPrefix(raw) {
  const text = String(raw || '').trim()
  const tabIndex = text.indexOf('\t')
  if (tabIndex > 0 && tabIndex <= 24) {
    const label = text.slice(0, tabIndex).trim()
    if (/^[A-Za-z\u4e00-\u9fff_-]+$/.test(label)) {
      return text.slice(tabIndex + 1).trim()
    }
  }
  return text
}

function responseText(payload) {
  if (typeof payload === 'string') return stripLanguageTabPrefix(payload)
  return stripLanguageTabPrefix(payload?.text || payload?.transcript || payload?.result?.text || '')
}

function normalizeSingleLinePrompt(value) {
  return String(value || '').replace(/\s*\r?\n\s*/g, ' ').trim()
}

function normalizeLanguageHint(raw) {
  const value = String(raw || '').trim().toLowerCase()
  if (!value || value === 'auto') return ''
  if (value === 'chinese' || value.startsWith('zh')) return 'zh'
  if (value === 'english' || value.startsWith('en')) return 'en'
  return value
}

export function createLocalHttpAsrPlugin({
  id,
  provider,
  label,
  description,
  model,
  envUrl,
}) {
  const manifest = definePluginManifest({
    id,
    version: '1.0.0',
    kind: 'stt',
    label,
    description,
    capabilities: ['stt.utterance', 'speech.transcribe', 'multilingual'],
    platforms: ['server', 'macos', 'windows', 'linux'],
    permissions: ['network.loopback'],
    runtime: 'local-sidecar',
    dataBoundary: 'local',
  })

  class LocalHttpAsrRecognizer {
    constructor(cascadeConfig, { onPartial, fetchImpl = globalThis.fetch } = {}) {
      this.config = cascadeConfig
      this.onPartial = onPartial
      this.fetchImpl = fetchImpl
      this.audio = []
      this.aborted = false
      this.controller = null
    }

    start() {
      const url = String(this.config?.stt?.url || '').trim()
      if (!url) throw new Error(`${provider} ASR 缺少 ${envUrl}`)
      if (typeof this.fetchImpl !== 'function') throw new Error(`${provider} ASR 需要可用的 fetch 实现`)
    }

    sendAudio(buffer) {
      if (!this.aborted && buffer?.length) this.audio.push(Buffer.from(buffer))
    }

    async finish({ timeoutMs = 30000 } = {}) {
      if (this.aborted || !this.audio.length) return ''
      const stt = this.config.stt
      this.controller = new AbortController()
      const timer = setTimeout(() => this.controller.abort(), timeoutMs)
      timer.unref?.()
      try {
        const url = String(stt.url).trim()
        const wav = pcm16Wav(Buffer.concat(this.audio), Number(stt.sampleRate) || 16000)
        const prompt = normalizeSingleLinePrompt(stt.context || stt.prompt)
        const language = normalizeLanguageHint(stt.language)
        const useOpenAiTranscriptions = url.endsWith('/v1/audio/transcriptions')

        let response
        if (useOpenAiTranscriptions) {
          const form = new FormData()
          form.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav')
          form.append('model', String(stt.model || model))
          form.append('response_format', 'json')
          if (language) form.append('language', language)
          if (prompt) form.append('prompt', prompt)
          response = await this.fetchImpl(url, {
            method: 'POST',
            headers: {
              ...(stt.apiKey ? { authorization: `Bearer ${stt.apiKey}` } : {}),
            },
            body: form,
            signal: this.controller.signal,
          })
        } else {
          response = await this.fetchImpl(url, {
            method: 'POST',
            headers: {
              'content-type': 'audio/wav',
              'x-provider': provider,
              'x-model': String(stt.model || model),
              ...(language ? { 'x-language': language } : {}),
              ...(prompt ? { 'x-context': prompt } : {}),
              ...(stt.apiKey ? { authorization: `Bearer ${stt.apiKey}` } : {}),
            },
            body: wav,
            signal: this.controller.signal,
          })
        }
        if (!response.ok) throw new Error(`${provider} ASR sidecar failed (HTTP ${response.status})`)
        const text = responseText(await response.json())
        this.onPartial?.(text)
        return text
      } catch (error) {
        if (this.aborted) return ''
        if (error?.name === 'AbortError') throw new Error(`${provider} ASR 服务响应超时`)
        throw new Error(`${provider} ASR 服务不可用：${error?.message || error}`)
      } finally {
        clearTimeout(timer)
        this.controller = null
      }
    }

    abort() {
      this.aborted = true
      this.controller?.abort()
      this.audio = []
    }
  }

  return {
    manifest,
    activate({ registerSttProvider }) {
      registerSttProvider(provider, (config, handlers) => new LocalHttpAsrRecognizer(config, handlers))
    },
  }
}

export const fireRedAsrPlugin = createLocalHttpAsrPlugin({
  id: 'qwaudio.stt.firered',
  provider: 'firered',
  label: 'FireRedASR 本地识别',
  description: '通过本地 sidecar 调用 FireRedASR，适合中文、方言和英文识别。',
  model: 'FireRedASR2-AED',
  envUrl: 'FIRERED_ASR_URL',
})

export const hojoAsrPlugin = createLocalHttpAsrPlugin({
  id: 'qwaudio.stt.hojo',
  provider: 'hojo',
  label: 'Hojo-ASR-Multi 本地识别',
  description: '通过本地 sidecar 调用 Hojo-ASR-Multi-V1 多语言识别。',
  model: 'HojoAI/Hojo-ASR-Multi-V1',
  envUrl: 'HOJO_ASR_URL',
})

export const MING_ASR_MODELS = Object.freeze([
  'inclusionAI/Ming-3.0-asr-tiny',
  'inclusionAI/Ming-3.0-audio-flash',
  'inclusionAI/Ming-3.0-audio-tiny',
])

export function normalizeMingAsrModel(raw) {
  const value = String(raw || '').trim()
  const key = value.toLowerCase()
  if (!key || key === 'tiny' || key === 'asr-tiny' || key === 'ming-3.0-asr-tiny') {
    return 'inclusionAI/Ming-3.0-asr-tiny'
  }
  if (key === 'flash' || key === 'audio-flash' || key === 'ming-3.0-audio-flash') {
    return 'inclusionAI/Ming-3.0-audio-flash'
  }
  if (key === 'audio-tiny' || key === 'ming-3.0-audio-tiny') {
    return 'inclusionAI/Ming-3.0-audio-tiny'
  }
  return value
}

export const mingAsrPlugin = createLocalHttpAsrPlugin({
  id: 'qwaudio.stt.ming',
  provider: 'ming',
  label: 'Ming-3.0-ASR 本地识别',
  description: '通过本地 sidecar 或 SGLang-Omni 调用。默认 Ming-3.0-asr-tiny 为 Ling-tiny-v3 + 音频编码器（8.6B 总参 / 2B 激活），支持中英、15 个方言测试集及热词与前文；也可改指向 audio-flash / audio-tiny。本机不安装这些权重。',
  model: 'inclusionAI/Ming-3.0-asr-tiny',
  envUrl: 'MING_ASR_URL',
})
