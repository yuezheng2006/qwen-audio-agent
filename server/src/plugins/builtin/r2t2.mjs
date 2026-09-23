import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { definePluginManifest } from '../manifest.mjs'
import {
  ASR_EOS,
  FRAME_BYTES,
  TAIL_SILENCE_MS,
  buildR2t2Header,
  detectR2t2Dialect,
  encodeR2t2Frame,
  readR2t2Reply,
  silenceR2t2Pcm,
} from '../../../../shared/r2t2-protocol.mjs'

export const r2t2PluginManifest = definePluginManifest({
  id: 'qwaudio.stt.r2t2',
  version: '1.0.0',
  kind: 'stt',
  label: '有道 Confucius4-R2T2 流式识别',
  description: '通过本机或国内可部署的 R2T2 WebSocket sidecar 做真流式转写；已提交文本只增不改。',
  capabilities: ['stt.stream', 'speech.transcribe', 'multilingual'],
  platforms: ['server', 'macos', 'windows', 'linux'],
  permissions: ['network.loopback'],
  runtime: 'local-sidecar',
  dataBoundary: 'local-first',
})

function resolveLanguage(config, languageHints) {
  const explicit = String(config?.stt?.language || '').trim()
  if (explicit) return explicit
  const hint = String(languageHints?.[0] || '').trim().toLowerCase()
  if (hint.startsWith('en')) return 'English'
  if (hint.startsWith('zh')) return 'Chinese'
  return 'Chinese'
}

export class R2T2Recognizer {
  constructor(cascadeConfig, {
    onPartial,
    languageHints,
    WebSocketImpl = WebSocket,
  } = {}) {
    this.config = cascadeConfig
    this.onPartial = onPartial
    this.languageHints = Array.isArray(languageHints) ? languageHints : []
    this.WebSocketImpl = WebSocketImpl
    this.url = String(cascadeConfig?.stt?.url || '').trim()
    this.dialect = detectR2t2Dialect(this.url)
    this.state = { text: '' }
    this.pcm = Buffer.alloc(0)
    this.seq = 0
    this.aborted = false
    this.failure = null
    this.ws = null
    this.socketOpen = false
    this.started = null
    this.finished = false
    this.finalResolvers = []
  }

  start({ timeoutMs = 10000 } = {}) {
    if (!this.url) throw new Error('R2T2 ASR 缺少 R2T2_ASR_URL 或 CASCADE_STT_URL')
    if (this.started) return this.started
    this.started = new Promise((resolve, reject) => {
      const ws = new this.WebSocketImpl(this.url)
      this.ws = ws
      let settled = false
      const timer = setTimeout(() => {
        finish(new Error('R2T2 任务启动超时'))
        ws.terminate()
      }, timeoutMs)
      const finish = error => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (error) reject(error)
        else resolve()
      }
      ws.on('open', () => {
        this.socketOpen = true
        ws.send(JSON.stringify(buildR2t2Header(this.dialect, {
          requestId: randomUUID(),
          language: resolveLanguage(this.config, this.languageHints),
          context: String(this.config?.stt?.context || ''),
          secretKey: String(this.config?.stt?.apiKey || ''),
        })))
        this.flushFrames()
        finish()
      })
      ws.on('message', raw => this.handleMessage(raw))
      ws.on('error', error => {
        this.failure = this.failure || error
        finish(new Error(`R2T2 ASR 服务不可用：${error?.message || error}`))
        this.resolveFinal()
      })
      ws.on('close', () => {
        this.socketOpen = false
        this.finished = true
        this.resolveFinal()
      })
    })
    return this.started
  }

  handleMessage(raw) {
    try {
      const reply = readR2t2Reply(this.dialect, raw, this.state)
      if (!reply) return
      if (reply.text) this.onPartial?.(reply.text)
      if (reply.final) this.resolveFinal()
    } catch (error) {
      this.failure = this.failure || error
      this.resolveFinal()
    }
  }

  sendAudio(buffer) {
    if (this.aborted || !buffer?.length) return
    this.pcm = Buffer.concat([this.pcm, Buffer.from(buffer)])
    this.flushFrames()
  }

  flushFrames({ end = false } = {}) {
    if (!this.socketOpen || this.aborted) return
    while (this.pcm.length >= FRAME_BYTES) {
      this.sendFrame(this.pcm.subarray(0, FRAME_BYTES))
      this.pcm = Buffer.from(this.pcm.subarray(FRAME_BYTES))
    }
    if (end && this.pcm.length) {
      this.sendFrame(this.pcm)
      this.pcm = Buffer.alloc(0)
    }
  }

  sendFrame(pcm) {
    if (!this.socketOpen || this.aborted) return
    this.ws.send(encodeR2t2Frame(this.dialect, pcm, this.seq))
    this.seq += 1
  }

  sendSilence(durationMs) {
    const silence = silenceR2t2Pcm(durationMs)
    for (let offset = 0; offset < silence.length; offset += FRAME_BYTES) {
      this.sendFrame(silence.subarray(offset, Math.min(offset + FRAME_BYTES, silence.length)))
    }
  }

  resolveFinal() {
    this.finished = true
    while (this.finalResolvers.length) this.finalResolvers.shift()?.()
  }

  async finish({ timeoutMs = 8000 } = {}) {
    if (this.aborted) return ''
    if (this.started) await this.started
    this.flushFrames({ end: true })
    if (this.dialect === 'native') this.sendSilence(TAIL_SILENCE_MS)
    try {
      this.ws?.send(ASR_EOS)
    } catch (error) {
      this.failure = this.failure || error
    }
    if (!this.finished && !this.failure) {
      const wait = new Promise(resolve => {
        this.finalResolvers.push(resolve)
        const timer = setTimeout(resolve, timeoutMs)
        timer.unref?.()
      })
      await wait
    }
    if (this.failure && !this.state.text) {
      throw new Error(`R2T2 ASR 服务不可用：${this.failure?.message || this.failure}`)
    }
    return this.state.text
  }

  abort() {
    this.aborted = true
    this.pcm = Buffer.alloc(0)
    this.socketOpen = false
    try {
      this.ws?.terminate()
    } catch {}
    this.resolveFinal()
  }
}

export function createR2t2Recognizer(cascadeConfig, handlers) {
  return new R2T2Recognizer(cascadeConfig, handlers)
}

export function createR2t2Plugin() {
  return {
    manifest: r2t2PluginManifest,
    activate({ registerSttProvider }) {
      registerSttProvider('r2t2', createR2t2Recognizer)
    },
  }
}
