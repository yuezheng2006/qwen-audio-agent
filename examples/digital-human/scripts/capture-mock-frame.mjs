// Drive the local Mock avatar renderer with a short speech-like PCM buffer and
// save one I420 frame as PNG. No GPU, no renderer token, no gateway.

import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { deflateSync, crc32 } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { startMockRendererServer } from '../providers/mock/mock-renderer-server.mjs'
import { ControlOp, RecordKind, encodeControl, encodeInputPcm, decodeRecord } from '../protocol/dhav.mjs'

const require = createRequire(import.meta.url)
const { WebSocket } = require('ws')

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const OUT_DIR = `${REPO_ROOT}output/digital-human`
const SAMPLE_RATE = 24000

function speechLikePcm(durationMs = 800) {
  const samples = new Int16Array(Math.round(SAMPLE_RATE * durationMs / 1000))
  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE
    const env = 0.45 + 0.55 * Math.sin(2 * Math.PI * 3.5 * t) ** 2
    const mixed = env * (
      0.42 * Math.sin(2 * Math.PI * 180 * t)
      + 0.32 * Math.sin(2 * Math.PI * 440 * t)
      + 0.18 * Math.sin(2 * Math.PI * 980 * t)
      + 0.1 * Math.sin(2 * Math.PI * 2400 * t)
    )
    samples[i] = Math.max(-32767, Math.min(32767, Math.round(mixed * 14000)))
  }
  return samples
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), ms)),
  ])
}

function i420Energy(i420, width, height) {
  let energy = 0
  const luma = width * height
  for (let i = 0; i < luma; i++) if (i420[i] > 32) energy += i420[i] - 16
  return energy
}

function i420ToRgb(i420, width, height) {
  const ySize = width * height
  const cSize = ySize / 4
  const cw = width / 2
  const rgb = Buffer.alloc(ySize * 3)
  const clamp = value => value < 0 ? 0 : value > 255 ? 255 : value
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const Y = i420[y * width + x]
      const U = i420[ySize + (y >> 1) * cw + (x >> 1)]
      const V = i420[ySize + cSize + (y >> 1) * cw + (x >> 1)]
      const C = Y - 16
      const D = U - 128
      const E = V - 128
      const offset = (y * width + x) * 3
      rgb[offset] = clamp((298 * C + 409 * E + 128) >> 8)
      rgb[offset + 1] = clamp((298 * C - 100 * D - 208 * E + 128) >> 8)
      rgb[offset + 2] = clamp((298 * C + 516 * D + 128) >> 8)
    }
  }
  return rgb
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, sum])
}

function rgbToPng(rgb, width, height) {
  const stride = width * 3
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

async function main() {
  const server = await startMockRendererServer({
    host: '127.0.0.1',
    port: 0,
    log: (name, fields) => console.log(`[mock-renderer] ${name}`, fields ?? ''),
  })
  const lines = [`renderer ${server.url}`]
  try {
    const created = await fetch(`${server.url}/v1/avatar/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        personaId: 'mock-default',
        protocolVersion: 1,
        inputFormat: { encoding: 'pcm_s16le', sampleRate: SAMPLE_RATE, channels: 1 },
      }),
    }).then(async response => {
      if (!response.ok) throw new Error(`session create failed: ${response.status} ${await response.text()}`)
      return response.json()
    })
    lines.push(`session ${created.avatarSessionId} video ${created.video.width}x${created.video.height}`)
    const input = new WebSocket(created.input.url, { headers: { authorization: `Bearer ${created.input.token}` } })
    const media = new WebSocket(created.media.url, { headers: { authorization: `Bearer ${created.media.token}` } })
    const frames = []
    media.on('message', data => {
      if (typeof data === 'string') return
      const record = decodeRecord(data)
      if (record.kind === RecordKind.PAIRED_AV) frames.push(record)
    })
    await Promise.all([input, media].map(socket => withTimeout(
      new Promise(resolve => socket.once('open', resolve)),
      3000,
      'websocket open',
    )))
    const turn = { avatarSessionId: created.avatarSessionId, responseId: 'mock-preview', generation: 0 }
    const pcm = speechLikePcm(800)
    input.send(encodeControl({ op: ControlOp.START, requestId: 'capture', turn }))
    input.send(encodeInputPcm({
      turn,
      sequence: 0,
      sampleOffset: 0,
      samples: pcm.length,
      payload: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength),
    }))
    input.send(encodeControl({
      op: ControlOp.FINISH,
      requestId: 'capture-finish',
      turn,
      lastAudioSequence: 0,
      totalSamples: pcm.length,
    }))
    await withTimeout(new Promise(resolve => {
      const timer = setInterval(() => {
        if (frames.length >= 8) { clearInterval(timer); resolve() }
      }, 40)
    }), 8000, 'paired frames')
    const best = frames.reduce((picked, frame) => {
      const energy = i420Energy(frame.video, frame.header.video.width, frame.header.video.height)
      return !picked || energy > picked.energy ? { frame, energy } : picked
    }, null)
    if (!best) throw new Error('renderer produced no paired video frame')
    const { width, height } = best.frame.header.video
    const png = rgbToPng(i420ToRgb(best.frame.video, width, height), width, height)
    mkdirSync(OUT_DIR, { recursive: true })
    const pngPath = `${OUT_DIR}/mock-frame.png`
    writeFileSync(pngPath, png)
    lines.push(`frames ${frames.length}`)
    lines.push(`saved ${pngPath} (${width}x${height}, luma energy ${best.energy}, pts ${best.frame.header.ptsUs})`)
    input.close()
    media.close()
    writeFileSync(`${OUT_DIR}/run.log`, `${lines.join('\n')}\n`)
    console.log(lines.join('\n'))
  } finally {
    await server.close()
  }
}

main().catch(error => {
  console.error(`[capture] ${error.stack || error.message}`)
  process.exitCode = 1
})
