import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURE_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../fixtures/audio',
)

// Minimal PCM16 little-endian WAV reader for test fixtures.
export function loadPcm16Wav(name, { sampleRate = 16000 } = {}) {
  const path = resolve(FIXTURE_DIR, name)
  const file = readFileSync(path)
  if (file.toString('ascii', 0, 4) !== 'RIFF' || file.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`not a WAV file: ${path}`)
  }
  let offset = 12
  let rate = 0
  let channels = 0
  let bits = 0
  let data
  while (offset + 8 <= file.length) {
    const id = file.toString('ascii', offset, offset + 4)
    const size = file.readUInt32LE(offset + 4)
    const start = offset + 8
    if (id === 'fmt ') {
      channels = file.readUInt16LE(start + 2)
      rate = file.readUInt32LE(start + 4)
      bits = file.readUInt16LE(start + 14)
    } else if (id === 'data') {
      data = file.subarray(start, start + size)
      break
    }
    offset = start + size + (size % 2)
  }
  if (!data) throw new Error(`missing data chunk: ${path}`)
  if (rate !== sampleRate) {
    throw new Error(`expected ${sampleRate} Hz, got ${rate} in ${name}`)
  }
  if (channels !== 1 || bits !== 16) {
    throw new Error(`expected mono PCM16, got ${channels}ch ${bits}bit in ${name}`)
  }
  return { path, sampleRate: rate, pcm: Buffer.from(data) }
}

export function chunkPcm(pcm, frameMs = 20, sampleRate = 16000) {
  const frameBytes = Math.round(sampleRate * frameMs / 1000) * 2
  const frames = []
  for (let i = 0; i < pcm.length; i += frameBytes) {
    frames.push(pcm.subarray(i, Math.min(i + frameBytes, pcm.length)))
  }
  return frames
}

export function silencePcm(durationMs, sampleRate = 16000) {
  const samples = Math.max(0, Math.round(sampleRate * durationMs / 1000))
  return Buffer.alloc(samples * 2)
}

export function tonePcm({
  durationMs,
  sampleRate = 16000,
  amplitude = 8000,
  hz = 440,
} = {}) {
  const samples = Math.max(0, Math.round(sampleRate * durationMs / 1000))
  const pcm = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i += 1) {
    const sample = Math.round(amplitude * Math.sin((2 * Math.PI * hz * i) / sampleRate))
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2)
  }
  return pcm
}

export function mixPcm16(base, overlay, { gain = 1, offsetBytes = 0 } = {}) {
  const out = Buffer.from(base)
  const start = Math.max(0, offsetBytes - (offsetBytes % 2))
  const end = Math.min(out.length, start + overlay.length)
  for (let i = start; i + 1 < end; i += 2) {
    const mixed = Math.round(out.readInt16LE(i) + overlay.readInt16LE(i - start) * gain)
    out.writeInt16LE(Math.max(-32768, Math.min(32767, mixed)), i)
  }
  return out
}

export async function feedPcmFrames(sendFrame, pcm, {
  frameMs = 20,
  sampleRate = 16000,
  paceMs = 0,
} = {}) {
  for (const frame of chunkPcm(pcm, frameMs, sampleRate)) {
    sendFrame(frame)
    if (paceMs > 0) await new Promise(resolve => setTimeout(resolve, paceMs))
  }
}

export function fixturePath(name) {
  return resolve(FIXTURE_DIR, name)
}
