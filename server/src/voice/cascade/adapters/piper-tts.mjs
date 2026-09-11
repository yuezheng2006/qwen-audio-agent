import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export class PiperSynthesizer {
  constructor(config, { onAudio } = {}) {
    this.onAudio = onAudio
    this.config = config?.tts || {}
    this.pending = []
    this.aborted = false
  }
  async start() {
    this.binary = process.env.PIPER_BIN || join(process.env.QWAUDIO_TTS_VENV || join(process.env.HOME || '', '.config/qwaudio/tts-venv'), 'bin/piper')
    // Default to a lightweight Chinese male voice; callers can override with
    // PIPER_MODEL or tts.piperModel for another language/accent.
    this.model = this.config.piperModel || process.env.PIPER_MODEL || join(process.env.HOME || '', '.config/qwaudio/piper-voices/zh_CN-chaowen-medium.onnx')
  }
  sendText(text) { const value = String(text || '').trim(); if (!this.aborted && value) this.pending.push(value) }
  async finish() {
    if (this.aborted) return
    const text = this.pending.splice(0).join(' '); if (!text) return
    const output = join(tmpdir(), `qwaudio-piper-${randomUUID()}.wav`)
    await new Promise((resolve, reject) => {
      const child = spawn(this.binary, ['--model', this.model, '--output_file', output], { stdio: ['pipe', 'ignore', 'pipe'] })
      let stderr = ''
      child.stderr.on('data', chunk => { stderr += chunk.toString() })
      child.on('error', reject)
      child.on('close', code => code === 0 ? resolve() : reject(new Error(`Piper TTS 失败：${stderr.slice(0, 200)}`)))
      child.stdin.end(JSON.stringify({ text }) + '\n')
    })
    try {
      const { execFile } = await import('node:child_process')
      const { promisify } = await import('node:util')
      const run = promisify(execFile)
      const result = await run(process.env.FFMPEG_BIN || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', output, '-f', 's16le', '-ac', '1', '-ar', String(this.config.sampleRate || 24000), 'pipe:1'], { maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' })
      if (!this.aborted) this.onAudio?.(Buffer.from(result.stdout || ''))
    } finally { await unlink(output).catch(() => {}) }
  }
  abort() { this.aborted = true; this.pending = [] }
}

export function createPiperSynthesizer(config, handlers) { return new PiperSynthesizer(config, handlers) }
