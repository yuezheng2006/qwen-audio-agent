/**
 * Persist generated chapter WAV files, concatenate a book, and pack a ZIP.
 * Audio lives beside CONTENT_DIR as `.audio/<contentId>.wav`.
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pcm16ToWav } from '../studio/preview.mjs'

const execFileAsync = promisify(execFile)

export const AUDIO_DIR_NAME = '.audio'
export const DEFAULT_JOIN_PAUSE_MS = 280

const CRC_TABLE = new Uint32Array(256)
for (let i = 0; i < 256; i += 1) {
  let crc = i
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1)
  CRC_TABLE[i] = crc >>> 0
}

export function hashChapterText(text) {
  return createHash('sha256').update(String(text || '')).digest('hex').slice(0, 16)
}

export function crc32(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || [])
  let crc = 0xffffffff
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export function audioDir(contentDir) {
  return join(String(contentDir || ''), AUDIO_DIR_NAME)
}

function pathsFor(contentDir, contentId) {
  const id = String(contentId || '').trim()
  if (!id) throw new Error('contentId is required')
  const dir = audioDir(contentDir)
  return {
    dir,
    wavPath: join(dir, `${id}.wav`),
    metaPath: join(dir, `${id}.json`),
  }
}

export function readWavPcm16(wav) {
  const data = Buffer.isBuffer(wav) ? wav : Buffer.from(wav || [])
  if (data.length < 44 || data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('需要有效的 WAV 音频')
  }
  let offset = 12
  let sampleRate = 0
  let channels = 0
  let bitsPerSample = 0
  let pcm = null
  while (offset + 8 <= data.length) {
    const id = data.toString('ascii', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    const bodyStart = offset + 8
    const bodyEnd = Math.min(data.length, bodyStart + size)
    if (id === 'fmt ' && bodyEnd - bodyStart >= 16) {
      const format = data.readUInt16LE(bodyStart)
      channels = data.readUInt16LE(bodyStart + 2)
      sampleRate = data.readUInt32LE(bodyStart + 4)
      bitsPerSample = data.readUInt16LE(bodyStart + 14)
      if (format !== 1) throw new Error('仅支持 PCM WAV')
    } else if (id === 'data') {
      pcm = data.subarray(bodyStart, bodyEnd)
    }
    offset = bodyStart + size + (size % 2)
  }
  if (!pcm?.length || !sampleRate || channels !== 1 || bitsPerSample !== 16) {
    throw new Error('仅支持单声道 16-bit PCM WAV')
  }
  return { pcm, sampleRate }
}

export function concatChapterWavs(wavs, { joinPauseMs = DEFAULT_JOIN_PAUSE_MS } = {}) {
  if (!Array.isArray(wavs) || !wavs.length) throw new Error('没有可拼接的章节音频')
  if (wavs.length === 1) return Buffer.from(wavs[0])
  const first = readWavPcm16(wavs[0])
  const pauseMs = Math.max(0, Math.min(1200, Number(joinPauseMs) || DEFAULT_JOIN_PAUSE_MS))
  const silence = Buffer.alloc(Math.round(first.sampleRate * pauseMs / 1000) * 2)
  const parts = []
  wavs.forEach((wav, index) => {
    const current = readWavPcm16(wav)
    if (current.sampleRate !== first.sampleRate) throw new Error('各章音频采样率必须一致')
    parts.push(current.pcm)
    if (index < wavs.length - 1 && silence.length) parts.push(silence)
  })
  return pcm16ToWav(Buffer.concat(parts), first.sampleRate)
}

export function loadChapterAudio(contentDir, contentId, textHash = '') {
  const { wavPath, metaPath } = pathsFor(contentDir, contentId)
  if (!existsSync(wavPath)) return null
  let meta = {}
  if (existsSync(metaPath)) {
    try { meta = JSON.parse(readFileSync(metaPath, 'utf8')) } catch { meta = {} }
  }
  const expected = String(textHash || '').trim()
  if (expected && meta.hash && meta.hash !== expected) return null
  const wav = readFileSync(wavPath)
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF') return null
  return {
    wav,
    ready: true,
    bytes: wav.length,
    generatedAt: meta.generatedAt || null,
    hash: meta.hash || '',
    chunks: meta.chunks || 1,
    voice: meta.voice || '',
  }
}

export function saveChapterAudio(contentDir, contentId, wav, {
  text = '',
  voice = '',
  chunks = 1,
} = {}) {
  const { dir, wavPath, metaPath } = pathsFor(contentDir, contentId)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const buffer = Buffer.isBuffer(wav) ? wav : Buffer.from(wav || [])
  writeFileSync(wavPath, buffer)
  const meta = {
    hash: hashChapterText(text),
    bytes: buffer.length,
    generatedAt: new Date().toISOString(),
    chunks: Number(chunks) || 1,
    voice: String(voice || ''),
  }
  writeFileSync(metaPath, `${JSON.stringify(meta)}\n`, 'utf8')
  return { ready: true, ...meta }
}

export function chapterAudioStatus(contentDir, contentId, textHash = '') {
  const loaded = loadChapterAudio(contentDir, contentId, textHash)
  if (!loaded) return { ready: false }
  return {
    ready: true,
    bytes: loaded.bytes,
    generatedAt: loaded.generatedAt,
    chunks: loaded.chunks,
  }
}

export function decorateBookCatalog(catalog, contentDir) {
  const books = Array.isArray(catalog?.books) ? catalog.books : []
  const loose = Array.isArray(catalog?.loose) ? catalog.loose : []
  const decorate = item => {
    const audio = chapterAudioStatus(contentDir, item.id)
    return { ...item, audio }
  }
  const nextBooks = books.map(book => {
    const chapters = (book.chapters || []).map(decorate)
    return {
      ...book,
      chapters,
      generatedCount: chapters.filter(chapter => chapter.audio?.ready).length,
    }
  })
  const nextLoose = loose.map(decorate)
  return {
    ...catalog,
    books: nextBooks,
    loose: nextLoose,
  }
}

export function safeAudioFilename(title, index = 0, extension = 'wav') {
  const order = String(index || 0).padStart(2, '0')
  const name = String(title || '章节音频').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 80) || '章节音频'
  return `${order}-${name}.${extension}`
}

function dosTime(date = new Date()) {
  const year = Math.max(0, date.getFullYear() - 1980)
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | Math.floor(date.getSeconds() / 2)
  const day = (year << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time, day }
}

export function zipStore(files) {
  const entries = (files || []).map(file => {
    const name = Buffer.from(String(file.name || 'audio.wav'), 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data || [])
    return { name, data, crc: crc32(data), ...dosTime() }
  })
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const local = Buffer.alloc(30 + entry.name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(entry.time, 10)
    local.writeUInt16LE(entry.day, 12)
    local.writeUInt32LE(entry.crc, 14)
    local.writeUInt32LE(entry.data.length, 18)
    local.writeUInt32LE(entry.data.length, 22)
    local.writeUInt16LE(entry.name.length, 26)
    local.writeUInt16LE(0, 28)
    entry.name.copy(local, 30)
    locals.push(local, entry.data)
    const central = Buffer.alloc(46 + entry.name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(entry.time, 12)
    central.writeUInt16LE(entry.day, 14)
    central.writeUInt32LE(entry.crc, 16)
    central.writeUInt32LE(entry.data.length, 20)
    central.writeUInt32LE(entry.data.length, 24)
    central.writeUInt16LE(entry.name.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    entry.name.copy(central, 46)
    centrals.push(central)
    offset += local.length + entry.data.length
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)
  return Buffer.concat([...locals, ...centrals, end])
}

export function collectGeneratedChapters(book, contentDir) {
  return (book?.chapters || []).flatMap((chapter, index) => {
    const audio = loadChapterAudio(contentDir, chapter.id)
    if (!audio) return []
    return [{
      ...chapter,
      index: index + 1,
      wav: audio.wav,
      filename: safeAudioFilename(chapter.title, index + 1),
    }]
  })
}

export function exportBookAudio(book, contentDir, { format = 'zip' } = {}) {
  if (format === 'm4b') {
    throw new Error('M4B 导出请使用 exportBookM4b')
  }
  const generated = collectGeneratedChapters(book, contentDir)
  if (!generated.length) throw new Error('还没有已生成的章节音频')
  const slug = String(book.slug || book.title || 'audiobook')
  if (format === 'book' || format === 'wav') {
    return {
      filename: `${slug}.wav`,
      mime: 'audio/wav',
      body: concatChapterWavs(generated.map(item => item.wav)),
      count: generated.length,
    }
  }
  return {
    filename: `${slug}.zip`,
    mime: 'application/zip',
    body: zipStore(generated.map(item => ({ name: item.filename, data: item.wav }))),
    count: generated.length,
  }
}

export function wavDurationMs(wav) {
  const { pcm, sampleRate } = readWavPcm16(wav)
  return Math.round((pcm.length / 2) * 1000 / sampleRate)
}

function escapeFfmeta(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/[=;#\n]/g, '\\$&')
}

export function buildAudiobookFfmetadata(book, chapters, { joinPauseMs = DEFAULT_JOIN_PAUSE_MS } = {}) {
  const lines = [';FFMETADATA1', `title=${escapeFfmeta(book?.title || book?.slug || '有声读物')}`]
  const pause = Math.max(0, Math.min(1200, Number(joinPauseMs) || DEFAULT_JOIN_PAUSE_MS))
  let cursor = 0
  ;(chapters || []).forEach((chapter, index) => {
    const duration = wavDurationMs(chapter.wav)
    const start = cursor
    const end = start + duration
    lines.push(
      '[CHAPTER]',
      'TIMEBASE=1/1000',
      `START=${start}`,
      `END=${end}`,
      `title=${escapeFfmeta(chapter.title || `第${index + 1}章`)}`,
    )
    cursor = end + (index < chapters.length - 1 ? pause : 0)
  })
  return `${lines.join('\n')}\n`
}

export async function exportBookM4b(book, contentDir, {
  runCommand = (command, args) => execFileAsync(command, args),
  ffmpegPath = process.env.FFMPEG_BIN || 'ffmpeg',
  workDir,
} = {}) {
  const generated = collectGeneratedChapters(book, contentDir)
  if (!generated.length) throw new Error('还没有已生成的章节音频')
  const slug = String(book.slug || book.title || 'audiobook')
  const wav = concatChapterWavs(generated.map(item => item.wav))
  const metadata = buildAudiobookFfmetadata(book, generated)
  const root = workDir || mkdtempSync(join(tmpdir(), 'qwaudio-m4b-'))
  const wavPath = join(root, 'book.wav')
  const metaPath = join(root, 'ffmetadata.txt')
  const outPath = join(root, `${slug}.m4b`)
  writeFileSync(wavPath, wav)
  writeFileSync(metaPath, metadata)
  try {
    await runCommand(ffmpegPath, [
      '-y', '-i', wavPath, '-i', metaPath,
      '-map_metadata', '1',
      '-c:a', 'aac', '-b:a', '64k',
      '-movflags', '+faststart',
      '-f', 'ipod',
      outPath,
    ])
    if (!existsSync(outPath)) throw new Error('ffmpeg 未写出 M4B 文件')
    return {
      filename: `${slug}.m4b`,
      mime: 'audio/mp4',
      body: readFileSync(outPath),
      count: generated.length,
    }
  } catch (error) {
    const message = String(error?.message || error)
    if (/ENOENT|not found|spawn ffmpeg/i.test(message)) {
      throw new Error('导出 M4B 需要本机 ffmpeg。也可以先下载 ZIP 或整书 WAV。')
    }
    throw new Error(message.includes('导出 M4B') ? message : `导出 M4B 失败：${message.slice(0, 240)}`)
  } finally {
    if (!workDir) {
      try { rmSync(root, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }
}
