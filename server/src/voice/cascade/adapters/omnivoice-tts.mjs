import { randomUUID } from 'node:crypto'
import { readFile as defaultReadFile, unlink as defaultUnlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const defaultRunCommand = promisify(execFile)

function clean(value) { return String(value || '').trim() }

export function buildOmniVoiceArgs(config, { text, output }) {
  const tts = config?.tts || {}
  const args = ['--model', clean(tts.model) || process.env.OMNIVOICE_MODEL || 'k2-fsa/OmniVoice', '--text', clean(text)]
  const refAudio = clean(tts.refAudio || tts.referenceAudio || tts.voice)
  const refText = clean(tts.refText || tts.referenceText)
  const instruction = clean(tts.instruction)
  if (refAudio) args.push('--ref_audio', refAudio)
  if (refText) args.push('--ref_text', refText)
  if (instruction) args.push('--instruct', instruction)
  args.push('--output', output)
  return args
}

function pcmFromWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF') return buffer
  let offset = 12; let format = null; let data = null
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4)
    const size = buffer.readUInt32LE(offset + 4); const start = offset + 8
    if (start + size > buffer.length) throw new Error('OmniVoice 返回的 WAV 文件不完整')
    if (id === 'fmt ' && size >= 16) format = { codec: buffer.readUInt16LE(start), channels: buffer.readUInt16LE(start + 2), bits: buffer.readUInt16LE(start + 14) }
    if (id === 'data') data = buffer.subarray(start, start + size)
    offset = start + size + (size % 2)
  }
  if (!format || format.codec !== 1 || format.channels !== 1 || format.bits !== 16 || !data?.length) throw new Error('OmniVoice 输出必须是单声道 PCM16 WAV')
  return data
}

export class OmniVoiceSynthesizer {
  constructor(config, { onAudio, runCommand = defaultRunCommand, readFile = defaultReadFile, unlink = defaultUnlink, outputPath, wavToPcm = pcmFromWav } = {}) {
    this.config = config || {}; this.onAudio = onAudio; this.runCommand = runCommand; this.readFile = readFile; this.unlink = unlink; this.wavToPcm = wavToPcm
    this.outputPath = outputPath || join(tmpdir(), `lingora-omnivoice-${randomUUID()}.wav`); this.pending = []; this.aborted = false
  }
  async start() { if (!this.aborted) this.started = true }
  sendText(text) { const value = clean(text); if (!this.aborted && value) this.pending.push(value) }
  async finish() {
    if (this.aborted) return
    const text = this.pending.splice(0).join(' '); if (!text) return
    try {
      await this.runCommand(process.env.OMNIVOICE_BIN || 'omnivoice-infer', buildOmniVoiceArgs(this.config, { text, output: this.outputPath }), { timeout: 30 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 })
      if (this.aborted) return
      const pcm = this.wavToPcm(Buffer.from(await this.readFile(this.outputPath)))
      if (!pcm?.length) throw new Error('OmniVoice 未返回音频')
      if (!this.aborted) this.onAudio?.(pcm)
    } catch (error) {
      if (this.aborted) return
      const detail = error instanceof Error ? error.message : String(error)
      throw new Error(`OmniVoice TTS 失败：${detail.slice(0, 300)}`)
    } finally { await this.unlink(this.outputPath).catch(() => {}) }
  }
  abort() { this.aborted = true; this.pending = [] }
}

export function createOmniVoiceSynthesizer(config, handlers) { return new OmniVoiceSynthesizer(config, handlers) }
