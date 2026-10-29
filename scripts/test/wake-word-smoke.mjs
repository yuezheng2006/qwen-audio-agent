// Offline fixture smoke test. This neither opens the microphone nor sends audio
// to a service. It is not a false-accept/reject benchmark.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { createSherpaWakeWordDetector } from '../../desktop/src/wake-word/sherpa-detector.mjs'

const options = {}
for (let index = 2; index < process.argv.length; index++) {
  const key = process.argv[index]
  if (key === '--expect-detection' || key === '--expect-no-detection') {
    if (options.expected !== undefined) throw new Error('Use only one expectation flag')
    options.expected = key === '--expect-detection'
  }
  else if (key === '--dual-stream') options.dualStream = true
  else if (['--model-root', '--phrases', '--wav', '--keyword-thresholds', '--max-active-paths'].includes(key) && process.argv[index + 1]) {
    options[key] = process.argv[++index]
  } else throw new Error(`Unknown argument: ${key}`)
}
if (!options['--model-root'] || !options['--wav']) {
  throw new Error('Usage: node scripts/test/wake-word-smoke.mjs --model-root DIR --wav FILE [--phrases TEXT] [--keyword-thresholds TEXT] [--max-active-paths N] [--dual-stream] [--expect-detection | --expect-no-detection]')
}
const require = createRequire(import.meta.url)
const { readWave } = require('sherpa-onnx')
const audio = readWave(resolve(options['--wav']))
if (audio.sampleRate !== 16000) throw new Error('Fixture must be a 16 kHz mono WAV')
const detector = await createSherpaWakeWordDetector({
  modelRoot: resolve(options['--model-root']), phrases: options['--phrases'],
  keywordThresholds: options['--keyword-thresholds'], maxActivePaths: options['--max-active-paths'],
  dualStream: options.dualStream === true,
})
const samples = new Float32Array(audio.samples.length + 16000)
samples.set(audio.samples)
let detections = 0
for (let offset = 0; offset < samples.length; offset += 1600) {
  const count = Math.min(1600, samples.length - offset)
  const pcm = Buffer.alloc(count * 2)
  for (let index = 0; index < count; index++) {
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[offset + index] * 32768))), index * 2)
  }
  if (detector.accept(pcm.toString('base64'))) detections++
}
console.log(JSON.stringify({
  fixture: resolve(options['--wav']), phrases: options['--phrases'] || '你好千问',
  durationMs: audio.samples.length / 16, detections,
  keywordThresholds: options['--keyword-thresholds'] || '',
  maxActivePaths: Number(options['--max-active-paths'] || 4), dualStream: options.dualStream === true,
  expectedDetection: options.expected ?? null,
  benchmark: false,
}, null, 2))
if (options.expected === true && detections === 0) process.exitCode = 1
if (options.expected === false && detections > 0) process.exitCode = 1
