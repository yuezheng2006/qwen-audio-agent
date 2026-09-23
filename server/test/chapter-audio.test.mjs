import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pcm16ToWav } from '../src/voice/studio/preview.mjs'
import {
  concatChapterWavs,
  decorateBookCatalog,
  exportBookAudio,
  exportBookM4b,
  buildAudiobookFfmetadata,
  hashChapterText,
  loadChapterAudio,
  saveChapterAudio,
  zipStore,
} from '../src/voice/reader/chapter-audio.mjs'
import { speakLongform } from '../src/voice/reader/longform-speak.mjs'

function tone(sampleRate = 24000, frames = 2400) {
  const pcm = Buffer.alloc(frames * 2)
  for (let i = 0; i < pcm.length; i += 2) pcm.writeInt16LE(800, i)
  return pcm16ToWav(pcm, sampleRate)
}

test('chapter audio persists, rejects stale hash, and zips numbered tracks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qwaudio-audio-'))
  const unpacked = mkdtempSync(join(tmpdir(), 'qwaudio-zip-'))
  try {
    const wav = tone()
    saveChapterAudio(dir, 'doc_a', wav, { text: '春天来了。', voice: 'narrator', chunks: 2 })
    const loaded = loadChapterAudio(dir, 'doc_a', hashChapterText('春天来了。'))
    assert.equal(loaded.ready, true)
    assert.equal(loaded.wav.length, wav.length)
    assert.equal(loadChapterAudio(dir, 'doc_a', hashChapterText('另一章')), null)
    const catalog = decorateBookCatalog({
      books: [{ slug: 'night', title: '夜话', chapters: [{ id: 'doc_a', title: '开端' }, { id: 'doc_b', title: '结尾' }] }],
      loose: [],
    }, dir)
    assert.equal(catalog.books[0].generatedCount, 1)
    assert.equal(catalog.books[0].chapters[0].audio.ready, true)
    const zip = exportBookAudio(catalog.books[0], dir, { format: 'zip' })
    assert.equal(zip.filename, 'night.zip')
    assert.equal(zip.body.toString('ascii', 0, 2), 'PK')
    const zipPath = join(unpacked, 'out.zip')
    writeFileSync(zipPath, zip.body)
    execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); names=z.namelist(); assert names==["01-开端.wav"], names; assert z.read(names[0])[:4]==b"RIFF"', zipPath])
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(unpacked, { recursive: true, force: true })
  }
})

test('concatenated book wav keeps chapter pcm and a pause', () => {
  const first = tone(24000, 1000)
  const second = tone(24000, 2000)
  const merged = concatChapterWavs([first, second], { joinPauseMs: 100 })
  assert.equal(merged.toString('ascii', 0, 4), 'RIFF')
  assert.ok(merged.length > first.length + second.length - 88)
})

test('zipStore is readable by python zipfile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qwaudio-crc-'))
  try {
    const zipPath = join(dir, 't.zip')
    writeFileSync(zipPath, zipStore([{ name: 'a.txt', data: Buffer.from('hello zip') }]))
    execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.read("a.txt")==b"hello zip"', zipPath])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('m4b export writes chapter metadata and calls ffmpeg', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qwaudio-m4b-'))
  const calls = []
  try {
    const first = tone(24000, 2400)
    const second = tone(24000, 4800)
    saveChapterAudio(dir, 'c1', first, { text: '一' })
    saveChapterAudio(dir, 'c2', second, { text: '二' })
    const book = {
      slug: 'night',
      title: '夜话',
      chapters: [{ id: 'c1', title: '开端' }, { id: 'c2', title: '结尾' }],
    }
    const meta = buildAudiobookFfmetadata(book, [
      { title: '开端', wav: first },
      { title: '结尾', wav: second },
    ], { joinPauseMs: 280 })
    assert.match(meta, /;FFMETADATA1/)
    assert.match(meta, /title=夜话/)
    assert.match(meta, /title=开端/)
    assert.match(meta, /title=结尾/)
    assert.match(meta, /START=0/)
    const exported = await exportBookM4b(book, dir, {
      ffmpegPath: 'ffmpeg',
      runCommand: async (command, args) => {
        calls.push({ command, args })
        writeFileSync(args.at(-1), Buffer.from('m4b-bytes'))
      },
    })
    assert.equal(exported.filename, 'night.m4b')
    assert.equal(exported.mime, 'audio/mp4')
    assert.equal(exported.body.toString(), 'm4b-bytes')
    assert.equal(exported.count, 2)
    assert.equal(calls[0].command, 'ffmpeg')
    assert.ok(calls[0].args.includes('-f'))
    assert.ok(calls[0].args.includes('ipod'))
    assert.match(calls[0].args.at(-1), /\.m4b$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('longform speak chunks then concatenates valid wavs', async () => {
  const spoken = []
  const result = await speakLongform({
    text: `${'春天来了。'.repeat(40)}\n\n${'夏天到了。'.repeat(40)}`,
    maxChars: 80,
    speakScript: async ({ text }) => {
      spoken.push(text)
      return { wav: tone() }
    },
  })
  assert.ok(spoken.length >= 2)
  assert.equal(result.chunks, spoken.length)
  assert.equal(result.wav.toString('ascii', 0, 4), 'RIFF')
})
