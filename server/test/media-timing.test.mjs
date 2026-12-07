import assert from 'node:assert/strict'
import test from 'node:test'
import { atempoFilter, createMediaTimingAdapter } from '../src/media/media-timing.mjs'

test('atempoFilter decomposes values outside FFmpeg safe range', () => {
  assert.equal(atempoFilter(2.5), 'atempo=2.00000000,atempo=1.25000000')
  assert.equal(atempoFilter(0.25), 'atempo=0.50000000,atempo=0.50000000')
  assert.throws(() => atempoFilter(0), /positive/)
})

test('timing adapter fits synthesized audio to the segment window', async () => {
  let call
  const adapter = createMediaTimingAdapter({
    runCommand: async (command, args) => { call = { command, args } },
  })
  const result = await adapter.fitSegment({
    segment: { id: 's1', startMs: 1000, endMs: 2200 },
    audioRef: 'artifact://dubbed/s1.wav',
    outputRef: 'artifact://timed/s1.wav',
    audioDurationMs: 1440,
  })
  assert.equal(call.command, 'ffmpeg')
  assert.deepEqual(call.args, [
    '-y', '-i', 'artifact://dubbed/s1.wav',
    '-filter:a', 'atempo=1.20000000,apad',
    '-t', '1.200000', '-c:a', 'pcm_s16le', 'artifact://timed/s1.wav',
  ])
  assert.equal(result.durationMs, 1200)
})

test('timing adapter rejects missing or invalid media timing inputs', async () => {
  const adapter = createMediaTimingAdapter({ runCommand: async () => {} })
  await assert.rejects(() => adapter.fitSegment({
    segment: { startMs: 0, endMs: 100 }, outputRef: 'x', audioDurationMs: 100,
  }), /audioRef/)
  await assert.rejects(() => adapter.fitSegment({
    segment: { startMs: 0, endMs: 100 }, audioRef: 'x', outputRef: 'y', audioDurationMs: 0,
  }), /audioDurationMs/)
})


test('overflow is rejected before running FFmpeg instead of truncating speech', async () => {
  let calls = 0
  const adapter = createMediaTimingAdapter({ runCommand: async () => { calls++ } })
  await assert.rejects(adapter.fitSegment({ segment: { id: 's1', startMs: 0, endMs: 1000 },
    audioRef: 'x', outputRef: 'y', audioDurationMs: 1251 }), error => error.code === 'media_timing_overflow' && error.quality.status === 'overflow')
  assert.equal(calls, 0)
})

test('short speech is slowed only to the lower bound and padded with silence', async () => {
  let args
  const adapter = createMediaTimingAdapter({ runCommand: async (_command, input) => { args = input } })
  const result = await adapter.fitSegment({ segment: { startMs: 0, endMs: 1000 }, audioRef: 'x', outputRef: 'y', audioDurationMs: 100 })
  assert(args.includes('atempo=0.85000000,apad'))
  assert.equal(result.quality.status, 'padded')
})

test('real FFmpeg preserves speech and pads a short clip to the timeline window', async t => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { mkdtemp, rm, readFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const run = promisify(execFile)
  try { await run('ffmpeg', ['-version']); await run('ffprobe', ['-version']) }
  catch (error) { if (error.code === 'ENOENT') return t.skip('FFmpeg not installed'); throw error }
  const dir = await mkdtemp(join(tmpdir(), 'media-timing-real-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const input = join(dir, 'short.wav'), output = join(dir, 'timed.wav')
  await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', '-ar', '24000', '-ac', '1', input])
  const adapter = createMediaTimingAdapter({ runCommand: run })
  await adapter.fitSegment({ segment: { startMs: 0, endMs: 1000 }, audioRef: input, outputRef: output, audioDurationMs: 200 })
  const metadata = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', output])).stdout)
  assert(Math.abs(Number(metadata.format.duration) - 1) < 0.01)
  const raw = join(dir, 'raw.pcm')
  await run('ffmpeg', ['-y', '-i', output, '-f', 's16le', raw])
  const pcm = await readFile(raw)
  assert(pcm.subarray(0, 4800).some(value => value !== 0), 'speech must remain audible')
  assert(pcm.subarray(-12000).every(value => value === 0), 'tail must be silence instead of extreme stretching')
})
