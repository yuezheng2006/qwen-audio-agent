import assert from 'node:assert/strict'
import test from 'node:test'
import { transcriptText, transcriptSrt } from '../src/transcription-export.js'

test('transcription exports preserve Chinese and millisecond boundaries', () => {
  const result = { segments: [{ text: '  第一段中文 ', startMs: 0, endMs: 1234 }, { text: '第二段', startMs: 3600123, endMs: 3601456 }] }
  assert.equal(transcriptText(result), '第一段中文\n第二段')
  assert.equal(transcriptSrt(result), '1\n00:00:00,000 --> 00:00:01,234\n第一段中文\n\n2\n01:00:00,123 --> 01:00:01,456\n第二段\n')
})

test('missing or invalid timestamps keep TXT but do not invent SRT timing', () => {
  for (const segment of [{ text: '中文' }, { text: '中文', startMs: -1, endMs: 12 }, { text: '中文', startMs: 12, endMs: 12 }]) {
    assert.equal(transcriptText({ segments: [segment] }), '中文')
    assert.equal(transcriptSrt({ segments: [segment] }), '')
  }
  assert.equal(transcriptSrt({ segments: [] }), '')
})

test('subtitle edits validate timing and VTT exports edited text', async () => {
  const { validateSubtitleEdits, transcriptVtt } = await import('../src/transcription-export.js')
  const segments = [{ startMs: 0, endMs: 1250, text: '校对后的中文', speakerId: '旁白' }]
  assert.equal(validateSubtitleEdits(segments), '')
  assert.match(transcriptVtt({ segments }), /WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.250\n校对后的中文/)
  assert.match(validateSubtitleEdits([{ ...segments[0], endMs: -1 }]), /时间无效/)
})

test('subtitle layout wraps sentence-only text without inventing cue timestamps', async () => {
  const { layoutSubtitles } = await import('../src/transcription-export.js')
  const result = layoutSubtitles([{ id: 'a', startMs: 100, endMs: 9100, text: '一二三四五六七八九十十一十二' }], { maxChars: 4, maxLines: 2 })
  assert.equal(result.segments.length, 1)
  assert.equal(result.segments[0].startMs, 100)
  assert.equal(result.segments[0].endMs, 9100)
  assert.equal(result.segments[0].text.replaceAll('\n', ''), '一二三四五六七八九十十一十二')
  assert.equal(result.warnings.length, 1)
})

test('subtitle layout splits only at actual word times and retains speaker and text', async () => {
  const { layoutSubtitles } = await import('../src/transcription-export.js')
  const result = layoutSubtitles([{ id: 'a', speakerId: '旁白', startMs: 0, endMs: 9000, text: '你好世界再次相见', words: [{ word: '你好世界', start: 0, end: 2 }, { word: '再次相见', start: 7, end: 9 }] }], { maxChars: 4, maxLines: 1 })
  assert.deepEqual(result.segments.map(item => [item.startMs, item.endMs, item.text, item.speakerId]), [[0, 2000, '你好世界', '旁白'], [7000, 9000, '再次相见', '旁白']])
  assert.equal(result.warnings.length, 0)
})
