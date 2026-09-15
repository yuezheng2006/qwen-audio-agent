#!/usr/bin/env node
/**
 * Download short Chinese speech with yt-dlp, convert to 16 kHz mono PCM16,
 * then verify production VAD and (when a DashScope key is present) real ASR.
 *
 * Audio stays under runtime/zh-audio/ and is not committed.
 *
 *   node scripts/verify-zh-reference-audio.mjs
 */
import { spawnSync } from 'node:child_process'
import { mkdir, writeFile, rm, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadRuntimeEnvironment } from '../shared/runtime-environment.mjs'
import { EnergyVad } from '../server/src/voice/cascade/vad.mjs'
import { pcm16DurationMs, pcm16Rms } from '../server/src/voice/cascade/pcm.mjs'
import { createRecognizer } from '../server/src/voice/cascade/adapters/stt.mjs'
import { DEFAULT_CASCADE_DASHSCOPE_WS_URL } from '../server/src/core/config.mjs'
import { chunkPcm, loadPcm16Wav, silencePcm } from '../server/test/helpers/pcm-wav.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
loadRuntimeEnvironment({
  root,
  env: process.env,
  generateSecret: false,
  prepareBackendRuntime: false,
  readOnly: true,
})

const ytDlp = process.env.YTDLP_BIN || 'yt-dlp'
const ffmpeg = process.env.FFMPEG_BIN || 'ffmpeg'
const ffprobe = process.env.FFPROBE_BIN || 'ffprobe'
const workRoot = resolve(root, 'runtime/zh-audio')
const sourceDir = join(workRoot, 'source')
const clipDir = join(workRoot, 'clips')
const reportDir = resolve(root, '.test-results/lingora')

const sources = [
  {
    id: 'yt-jingyesi',
    url: 'https://www.youtube.com/watch?v=Hu1b9zj4D4Y',
    license: 'local verification clip only, not committed',
  },
  {
    id: 'yt-chunxiao',
    url: 'https://www.youtube.com/watch?v=nXCxXjyGs2I',
    license: 'local verification clip only, not committed',
  },
]

function run(command, args, { timeout = 120000, allowFail = false } = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    timeout,
    maxBuffer: 16 * 1024 * 1024,
  })
  if (result.error) {
    if (allowFail) return { ...result, status: result.status ?? 1 }
    throw result.error
  }
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${command} failed (${result.status}): ${(result.stderr || result.stdout || '').slice(0, 800)}`)
  }
  return result
}

function probeDuration(path) {
  const raw = run(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', path,
  ]).stdout.trim()
  const duration = Number(raw)
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`bad duration for ${path}`)
  return duration
}

function downloadSource(source) {
  const template = join(sourceDir, `${source.id}.%(ext)s`)
  const args = [
    '--no-playlist', '--no-part', '--no-warnings',
    // Progressive itag 18 avoids DASH 403; convert to 16 kHz locally afterwards.
    '-f', '18/bestaudio/best',
    '--retries', '8',
    '--fragment-retries', '8',
    '--max-filesize', '40M',
    '-o', template,
  ]
  if (source.section) args.push('--download-sections', source.section)
  if (process.env.YTDLP_PROXY || process.env.HTTPS_PROXY) {
    args.push('--proxy', process.env.YTDLP_PROXY || process.env.HTTPS_PROXY)
  }
  args.push('--', source.url)
  const browser = process.env.YTDLP_COOKIES_BROWSER || 'chrome'
  if (browser !== 'none') {
    const withCookies = run(ytDlp, ['--cookies-from-browser', browser, ...args], {
      timeout: 180000,
      allowFail: true,
    })
    if (withCookies.status === 0) return { ok: true, cookies: true }
    const anonymous = run(ytDlp, args, { timeout: 180000, allowFail: true })
    if (anonymous.status === 0) return { ok: true, cookies: false }
    return {
      ok: false,
      error: String(withCookies.stderr || anonymous.stderr || withCookies.stdout || 'download failed').slice(0, 400),
    }
  }
  const first = run(ytDlp, args, { timeout: 180000, allowFail: true })
  if (first.status === 0) return { ok: true, cookies: false }
  return {
    ok: false,
    error: String(first.stderr || first.stdout || 'download failed').slice(0, 400),
  }
}

function convertToCascadeWav(input, output, { start = 20, duration = 40 } = {}) {
  run(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', String(start),
    '-t', String(duration),
    '-i', input,
    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
    output,
  ])
}

function speechRanges(path, duration) {
  const result = run(ffmpeg, [
    '-hide_banner', '-i', path,
    '-af', 'silencedetect=noise=-32dB:d=0.28',
    '-f', 'null', '-',
  ], { allowFail: true })
  const log = `${result.stderr}\n${result.stdout}`
  const events = []
  for (const line of log.split('\n')) {
    const start = line.match(/silence_start:\s*([\d.]+)/)
    const end = line.match(/silence_end:\s*([\d.]+)/)
    if (start) events.push({ type: 'start', t: Number(start[1]) })
    if (end) events.push({ type: 'end', t: Number(end[1]) })
  }
  events.sort((a, b) => a.t - b.t)
  const ranges = []
  let inSpeech = !log.includes('silence_end:') || (events[0] && events[0].type === 'start')
  let from = 0
  if (events[0]?.type === 'end') inSpeech = false
  for (const event of events) {
    if (event.type === 'start' && inSpeech) {
      ranges.push([from, event.t])
      inSpeech = false
    } else if (event.type === 'end' && !inSpeech) {
      from = event.t
      inSpeech = true
    }
  }
  if (inSpeech) ranges.push([from, duration])
  return ranges.filter(([start, end]) => end - start >= 0.55)
}

function extractClip(input, output, start, end) {
  const duration = Math.min(2.4, Math.max(0.9, end - start))
  run(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', start.toFixed(3), '-t', duration.toFixed(3),
    '-i', input,
    '-af', 'apad=pad_dur=0.45',
    '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
    output,
  ])
}

function runVad(pcm) {
  const events = []
  const vad = new EnergyVad({
    sampleRate: 16000,
    threshold: 0.04,
    minSpeechMs: 320,
    silenceMs: 650,
    maxSpeechMs: 12000,
    onSpeechStart: () => events.push('start'),
    onSpeechEnd: reason => events.push(`end:${reason}`),
  })
  for (const frame of chunkPcm(pcm, 20)) vad.push(frame)
  if (vad.speaking) vad.finishSpeech('flush')
  return {
    durationMs: Math.round(pcm16DurationMs(pcm, 16000)),
    rms: Number(pcm16Rms(pcm).toFixed(4)),
    events,
    opened: events.includes('start'),
    committed: events.some(event => event.startsWith('end:')),
  }
}

async function runAsr(pcm) {
  const apiKey = String(process.env.DASHSCOPE_API_KEY || '').trim()
  if (!apiKey) return { skipped: true, reason: 'no_dashscope_key' }
  const recognizer = createRecognizer({
    dashscopeWsUrl: process.env.CASCADE_DASHSCOPE_WS_URL || DEFAULT_CASCADE_DASHSCOPE_WS_URL,
    stt: {
      provider: 'dashscope',
      model: process.env.CASCADE_STT_MODEL || 'qwen-audio-3.0-asr-flash-streaming',
      apiKey,
    },
  }, {})
  const started = Date.now()
  await recognizer.start()
  recognizer.sendAudio(pcm)
  const transcript = await recognizer.finish({ timeoutMs: 20000 })
  recognizer.abort()
  return {
    skipped: false,
    ms: Date.now() - started,
    transcript,
    hasHan: /[\u4e00-\u9fff]/.test(transcript || ''),
  }
}

async function main() {
  const force = process.argv.includes('--force')
  if (force) await rm(workRoot, { recursive: true, force: true })
  await mkdir(sourceDir, { recursive: true })
  await rm(clipDir, { recursive: true, force: true })
  await mkdir(clipDir, { recursive: true })
  await mkdir(reportDir, { recursive: true })

  const downloads = []
  for (const source of sources) {
    const existing = (await readdir(sourceDir).catch(() => []))
      .filter(name => name.startsWith(`${source.id}.`) && !name.includes('.16k.'))
    if (existing.length && !force) {
      process.stderr.write(`reuse ${existing[0]}\n`)
      downloads.push({
        id: source.id,
        url: source.url,
        license: source.license,
        ok: true,
        cookies: null,
        file: existing[0],
        reused: true,
        error: null,
      })
      continue
    }
    process.stderr.write(`download ${source.id}\n`)
    const result = downloadSource(source)
    const downloaded = result.ok
      ? (await readdir(sourceDir)).filter(name => name.startsWith(`${source.id}.`) && !name.includes('.16k.'))
      : []
    downloads.push({
      id: source.id,
      url: source.url,
      license: source.license,
      ok: Boolean(result.ok && downloaded.length),
      cookies: Boolean(result.cookies),
      file: downloaded[0] || null,
      error: result.ok ? null : result.error,
    })
  }

  const clips = []
  for (const download of downloads.filter(item => item.ok)) {
    const input = join(sourceDir, download.file)
    const wav = join(sourceDir, `${download.id}.16k.wav`)
    convertToCascadeWav(input, wav)
    const duration = probeDuration(wav)
    let ranges = speechRanges(wav, duration)
      .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
    if (ranges.length < 2) {
      ranges = [
        [Math.min(0.4, duration * 0.1), Math.min(duration, 2.2)],
        [Math.min(duration * 0.45, Math.max(0, duration - 2.4)), Math.min(duration, duration * 0.45 + 1.8)],
      ].filter(([start, end]) => end - start >= 0.55)
    }
    const picked = ranges.slice(0, 2).sort((a, b) => a[0] - b[0])
    for (const [index, [start, end]] of picked.entries()) {
      const name = `${download.id}-${index + 1}.wav`
      const output = join(clipDir, name)
      extractClip(wav, output, start, end)
      const { pcm } = loadPcm16Wav(output)
      const vad = runVad(Buffer.concat([pcm, silencePcm(200)]))
      clips.push({
        name,
        source: download.id,
        startMs: Math.round(start * 1000),
        vad,
      })
    }
  }

  const demo = resolve(root, 'web/public/demos/lingora/media/voice-agent-demo.wav')
  const demoPcm = loadPcm16Wav(demo).pcm
  clips.push({
    name: 'voice-agent-demo.wav',
    source: 'repo-synthetic-mandarin',
    startMs: 0,
    vad: runVad(demoPcm),
  })

  const downloadedClips = clips.filter(clip => clip.source !== 'repo-synthetic-mandarin')
  const asrClips = [
    ...downloadedClips.filter(clip => clip.vad.opened),
    ...downloadedClips.filter(clip => !clip.vad.opened),
  ].slice(0, 4)
  const asr = []
  for (const clip of asrClips) {
    const { pcm } = loadPcm16Wav(join(clipDir, clip.name))
    process.stderr.write(`asr ${clip.name}\n`)
    try {
      asr.push({ name: clip.name, ...(await runAsr(pcm)) })
    } catch (error) {
      asr.push({ name: clip.name, skipped: false, error: String(error.message || error).slice(0, 240) })
    }
  }

  const opened = clips.filter(clip => clip.vad.opened).length
  const asrHan = asr.filter(item => item.hasHan).length
  const report = {
    measuredAt: new Date().toISOString(),
    boundary: 'yt-dlp 拉取的中文语音只放在 runtime/zh-audio，不进 git。VAD 用生产默认阈值。ASR 走本机已配置的 DashScope 流式识别；失败不代表级联协议坏了。YouTube 片段仅供本机验证，不要再分发。',
    downloads,
    clips,
    asr,
    summary: {
      downloaded: downloads.filter(item => item.ok).length,
      clips: clips.length,
      vadOpened: opened,
      asrChinese: asrHan,
    },
  }
  await writeFile(join(reportDir, 'zh-reference-audio.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(join(reportDir, 'zh-reference-audio.md'), [
    '# 中文参考音验证',
    '',
    report.boundary,
    '',
    `下载成功 ${report.summary.downloaded}/${downloads.length}；VAD 启轮 ${opened}/${clips.length}；识别出汉字 ${asrHan}/${asr.length}。`,
    '',
    '## 下载',
    '',
    ...downloads.map(item => `- ${item.id}: ${item.ok ? item.file : item.error}`),
    '',
    '## VAD',
    '',
    '| 片段 | 来源 | 时长 ms | RMS | 事件 |',
    '|---|---|---:|---:|---|',
    ...clips.map(clip => `| ${clip.name} | ${clip.source} | ${clip.vad.durationMs} | ${clip.vad.rms} | ${clip.vad.events.join(', ') || 'none'} |`),
    '',
    '## ASR',
    '',
    ...asr.map(item => `- ${item.name}: ${item.skipped ? item.reason : (item.error || item.transcript || '(empty)')}`),
    '',
  ].join('\n'))

  const failed = opened < 1 || (asr.length && asr.every(item => !item.skipped && !item.hasHan && item.error))
  if (failed) process.exitCode = 1
  process.stdout.write(`${JSON.stringify(report.summary)}\n`)
}

await main()
