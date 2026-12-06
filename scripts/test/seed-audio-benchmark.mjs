import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SEED_AUDIO_BENCHMARKS } from '../../shared/seed-audio-benchmarks.mjs'
import { createSeedAudioProvider } from '../../server/src/media/seed-audio-provider.mjs'

const args = process.argv.slice(2)
const live = args.includes('--live')
const outputArg = args.find(value => value.startsWith('--output='))?.slice('--output='.length)
const defaultOutput = `output/seed-audio-benchmark-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`
const outputDir = resolve(process.cwd(), outputArg || defaultOutput)

function wavInfo(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return null
  let offset = 12, byteRate = 0, dataBytes = 0, sampleRate = 0, channels = 0
  while (offset + 8 <= bytes.length) {
    const name = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    if (name === 'fmt ' && size >= 16 && start + 16 <= bytes.length) {
      channels = bytes.readUInt16LE(start + 2); sampleRate = bytes.readUInt32LE(start + 4); byteRate = bytes.readUInt32LE(start + 8)
    }
    if (name === 'data') { dataBytes = size; break }
    offset = start + size + size % 2
  }
  return { sampleRate, channels, dataBytes, durationMs: byteRate ? Math.round(dataBytes / byteRate * 1000) : null }
}

if (!live) {
  process.stdout.write(`${JSON.stringify({ mode: 'dry-run', outputDir, cases: SEED_AUDIO_BENCHMARKS.map(({ id, title, dimension }) => ({ id, title, dimension })), note: 'No API calls were made. Pass --live to generate audio; each case may consume cloud quota.' }, null, 2)}\n`)
  process.exit(0)
}

const provider = createSeedAudioProvider()
if (!provider.configured) {
  process.stderr.write('ARK_API_KEY is not set.\n')
  process.exit(2)
}
await mkdir(outputDir, { recursive: true })
const report = { suite: 'seed-audio-1.5-public-dimensions', model: provider.model, startedAt: new Date().toISOString(), cases: [] }
for (const item of SEED_AUDIO_BENCHMARKS) {
  const startedAt = Date.now()
  try {
    const result = await provider.generate({ prompt: item.prompt, outputFormat: 'wav', audioConfig: { sample_rate: 44100 }, watermark: true })
    const outputs = []
    for (const [index, output] of result.outputs.entries()) {
      const filename = `${item.id}-${index + 1}.wav`
      const outputPath = resolve(outputDir, filename)
      await writeFile(outputPath, output.bytes, { flag: 'wx' })
      outputs.push({ filename, bytes: output.bytes.length, sha256: createHash('sha256').update(output.bytes).digest('hex'), wav: wavInfo(output.bytes) })
    }
    report.cases.push({ id: item.id, title: item.title, dimension: item.dimension, status: 'passed', elapsedMs: Date.now() - startedAt, requestId: result.id, usage: result.usage, outputs })
    process.stdout.write(`PASS ${item.id}: ${outputs.length} track(s), ${(Date.now() - startedAt) / 1000}s\n`)
  } catch (error) {
    report.cases.push({ id: item.id, title: item.title, dimension: item.dimension, status: 'failed', elapsedMs: Date.now() - startedAt, errorCode: error.code || null, error: error.message })
    process.stderr.write(`FAIL ${item.id}: ${error.message}\n`)
    if (error.status === 401 || error.status === 403 || error.status === 404 || error.code === 'ark_api_key_missing') break
  }
}
report.finishedAt = new Date().toISOString()
report.passed = report.cases.filter(item => item.status === 'passed').length
report.failed = report.cases.filter(item => item.status === 'failed').length
const reportPath = resolve(outputDir, 'report.json')
await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' })
process.stdout.write(`Report: ${reportPath}\n${report.passed}/${report.cases.length} passed\n`)
if (report.failed) process.exitCode = 1
