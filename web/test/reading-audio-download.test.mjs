import assert from 'node:assert/strict'
import test from 'node:test'
import { readingAudioFilename } from '../src/reading-audio-download.js'

test('chapter download uses actual WAV signature and safe chapter title', async () => {
  const wav = new Blob(['RIFF', new Uint8Array(4), 'WAVEfmt '], { type: 'audio/mpeg' })
  assert.equal(await readingAudioFilename(wav, '第一章/春天'), '第一章-春天.wav')
})

test('chapter download identifies MP3 and rejects an error body disguised as WAV', async () => {
  assert.equal(await readingAudioFilename(new Blob(['ID3recording']), '第二章'), '第二章.mp3')
  await assert.rejects(readingAudioFilename(new Blob(['{"error":"failed"}'], { type: 'audio/wav' }), '第三章'), /格式无法识别/)
  await assert.rejects(readingAudioFilename(new Blob([new Uint8Array([0xff, 0xf1, 0x50, 0x80])]), 'AAC'), /格式无法识别/)
})
