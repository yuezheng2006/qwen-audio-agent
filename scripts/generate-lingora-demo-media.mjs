#!/usr/bin/env node
// Offline, synthetic fixture; writes only the fixed, project-owned demo directory.
import { spawnSync } from 'node:child_process'
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = join(root, 'web/public/demos/lingora/media')
const files = ['voice-agent-demo.wav', 'voice-agent-demo.mp4', 'transcript.txt', 'subtitles.srt', 'manifest.json']
const sentences = [
  '欢迎来到青禾书屋的周末朗读会。',
  '请带上一本喜欢的书，分享一段打动你的文字。',
  '朗读结束后，我们一起交流阅读的感受。',
  '你可以导入这段音频，体验中文转录和字幕导出。',
  '也可以将这张活动卡片，制作成新的配音视频。',
  '本活动为虚构演示，声音由系统合成。',
]
const generator = 'scripts/generate-lingora-demo-media.mjs'
const force = process.argv.includes('--force')
if (process.argv.slice(2).some(arg => arg !== '--force')) throw new Error('Usage: node scripts/generate-lingora-demo-media.mjs [--force]')
if (process.platform !== 'darwin') throw new Error('Generation requires macOS /usr/bin/say with the Tingting Chinese voice. Committed fixtures work on other platforms.')
const ffmpeg = process.env.FFMPEG_BIN || 'ffmpeg'
const ffprobe = process.env.FFPROBE_BIN || 'ffprobe'
function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}): ${result.stderr}`)
  return result.stdout
}
async function exists(path) { try { await access(path); return true } catch { return false } }
const existing = (await Promise.all(files.map(async file => await exists(join(output, file)) ? file : null))).filter(Boolean)
if (existing.length) {
  if (!force) throw new Error(`Demo files already exist (${existing.join(', ')}). Use --force only to replace this generator's fixture files.`)
  const previous = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'))
  if (previous.generator !== generator) throw new Error('Refusing to overwrite files without a matching generated-fixture manifest.')
}
const voice = 'Tingting'
if (!run('/usr/bin/say', ['-v', '?']).split('\n').some(line => /^Tingting\s+zh_CN\s/.test(line))) throw new Error('Install the macOS Tingting (Chinese, mainland) system voice first.')
const font = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'
await access(font)
const work = await mkdtemp(join(tmpdir(), 'lingora-demo-media-'))
function probe(path) { return JSON.parse(run(ffprobe, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', path])) }
function timestamp(ms) {
  const value = Math.round(ms)
  const hours = Math.floor(value / 3600000)
  const minutes = Math.floor(value / 60000) % 60
  const seconds = Math.floor(value / 1000) % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(value % 1000).padStart(3, '0')}`
}
try {
  const segments = []
  let samples = 0
  for (const [index, text] of sentences.entries()) {
    const input = join(work, `line-${index}.txt`)
    const aiff = join(work, `line-${index}.aiff`)
    const wav = join(work, `line-${index}.wav`)
    await writeFile(input, text)
    run('/usr/bin/say', ['-v', voice, '-r', '190', '-f', input, '-o', aiff])
    run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav])
    const stream = probe(wav).streams.find(item => item.codec_type === 'audio')
    const length = Number(stream.duration_ts)
    if (stream.time_base !== '1/16000' || !Number.isInteger(length)) throw new Error('Unexpected WAV sample clock')
    segments.push({ text, startMs: samples / 16, endMs: (samples + length) / 16, samples: length })
    samples += length
  }
  await writeFile(join(work, 'parts.txt'), sentences.map((_, i) => `file 'line-${i}.wav'`).join('\n') + '\n')
  const wav = join(work, files[0])
  run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'parts.txt'), '-c:a', 'copy', wav])
  const duration = samples / 16000
  if (duration < 20 || duration > 35) throw new Error(`Demo duration ${duration.toFixed(3)}s is outside 20–35s. No outputs published.`)
  await writeFile(join(work, 'title.txt'), '青禾书屋 · 周末朗读会')
  await writeFile(join(work, 'subtitle.txt'), '中文转录  /  字幕导出  /  视频配音')
  await writeFile(join(work, 'notice.txt'), '系统合成声音 · 仅用于功能演示')
  const draw = (name, size, color, y) => `drawtext=fontfile='${font}':textfile='${join(work, name)}':fontcolor=${color}:fontsize=${size}:x=(w-tw)/2:y=${y}`
  const filter = [draw('title.txt', 52, '0xF4EEE4', 245), draw('subtitle.txt', 28, '0xBDA6C6', 330), draw('notice.txt', 23, '0xA4A4AF', 570)].join(',')
  const mp4 = join(work, files[1])
  let videoInput = ['-f', 'lavfi', '-i', 'color=c=0x15131B:s=1280x720:r=12']
  let videoFilter = ['-vf', filter]
  if (!run(ffmpeg, ['-hide_banner', '-filters']).includes(' drawtext ')) {
    // Minimal macOS-native vector card fallback for FFmpeg builds without libfreetype.
    const swift = `import AppKit
let directory = CommandLine.arguments[1]
let image = NSImage(size: NSSize(width: 1280, height: 720))
image.lockFocus()
NSColor(srgbRed: 0.082, green: 0.075, blue: 0.106, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: 1280, height: 720).fill()
for (file, size, y) in [("title.txt", CGFloat(52), CGFloat(410)), ("subtitle.txt", CGFloat(28), CGFloat(330)), ("notice.txt", CGFloat(23), CGFloat(125))] {
 let value = try String(contentsOfFile: directory + "/" + file, encoding: .utf8)
 let attrs: [NSAttributedString.Key: Any] = [.font: NSFont(name: "PingFang SC", size: size) ?? NSFont.systemFont(ofSize: size), .foregroundColor: NSColor(srgbRed: 0.93, green: 0.89, blue: 0.95, alpha: 1)]
 let text = NSAttributedString(string: value, attributes: attrs)
 text.draw(at: NSPoint(x: (1280 - text.size().width) / 2, y: y))
}
image.unlockFocus()
let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: directory + "/card.png"))
`
    await writeFile(join(work, 'render-card.swift'), swift)
    run('/usr/bin/swift', [join(work, 'render-card.swift'), work])
    videoInput = ['-loop', '1', '-framerate', '12', '-i', join(work, 'card.png')]
    videoFilter = ['-vf', 'scale=1280:720']
  }
  run(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...videoInput, '-i', wav, ...videoFilter, '-t', String(duration), '-c:v', 'libx264', '-preset', 'medium', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', mp4])
  const videoInfo = probe(mp4)
  const audioInfo = probe(wav)
  if (!videoInfo.streams.some(s => s.codec_type === 'video' && s.codec_name === 'h264') || !videoInfo.streams.some(s => s.codec_type === 'audio')) throw new Error('Video is missing a playable video/audio stream')
  const audioStream = audioInfo.streams.find(s => s.codec_type === 'audio')
  if (audioStream.codec_name !== 'pcm_s16le' || audioStream.channels !== 1 || audioStream.sample_rate !== '16000') throw new Error('Invalid WAV format')
  if (Math.abs(Number(videoInfo.format.duration) - duration) > 0.2) throw new Error('Video and WAV durations diverge')
  const totalBytes = Number(audioInfo.format.size) + Number(videoInfo.format.size)
  if (totalBytes > 5 * 1024 * 1024) throw new Error('Fixture media exceeds 5 MiB budget')
  await writeFile(join(work, 'transcript.txt'), sentences.join('\n') + '\n')
  await writeFile(join(work, 'subtitles.srt'), segments.map((segment, i) => `${i + 1}\n${timestamp(segment.startMs)} --> ${timestamp(segment.endMs)}\n${segment.text}\n`).join('\n'))
  await writeFile(join(work, 'manifest.json'), JSON.stringify({
    generator, source: 'Original Chinese fixture text, synthesized offline by macOS system say',
    voice, synthetic: true, voiceCloning: false, rate: 190,
    durationSeconds: duration, videoDurationSeconds: Number(videoInfo.format.duration),
    audio: { file: files[0], codec: 'pcm_s16le', sampleRate: 16000, channels: 1, samples },
    video: { file: files[1], codec: 'h264', width: 1280, height: 720, frameRate: 12, audioCodec: 'aac' },
    totalMediaBytes: totalBytes, segments,
  }, null, 2) + '\n')
  // Publish only after generation and validation finish. --force is limited to our known files.
  await mkdir(output, { recursive: true })
  for (const file of files) await copyFile(join(work, file), join(output, file))
  console.log(JSON.stringify({ output, durationSeconds: duration, totalMediaBytes: totalBytes, files }, null, 2))
} finally {
  await rm(work, { recursive: true, force: true })
}
