import assert from 'node:assert/strict'
import test from 'node:test'
import {
  emptyTranslateLog,
  pacingCaption,
  reduceTranslateLog,
  schedulePlaybackCursor,
  shouldPauseMic,
  speakTranslation,
  translationLines,
  translationScript,
} from '../src/live-translate.js'
import { liveTranslateSocketUrl } from '../src/app-paths.js'

test('translate log locks source cuts and fills the matching translation', () => {
  let log = emptyTranslateLog()
  log = reduceTranslateLog(log, { type: 'source.partial', text: 'hello world' })
  assert.equal(log.sourceDraft, 'hello world')
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_1', text: 'hello world', side: 'source' })
  assert.equal(log.sourceDraft, '')
  assert.equal(log.turns[0].source, 'hello world')
  log = reduceTranslateLog(log, { type: 'translation.partial', sourceId: 'src_1', text: '你好' })
  log = reduceTranslateLog(log, { type: 'translation.committed', sourceId: 'src_1', text: '你好世界' })
  assert.equal(log.turns[0].translation, '你好世界')
  log = reduceTranslateLog(log, { type: 'pipeline', stage: 'tts' })
  assert.equal(log.pipeline, 'tts')
})

test('source committed keeps an already attached translation', () => {
  let log = emptyTranslateLog()
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_1', text: 'Hel', side: 'source' })
  log = reduceTranslateLog(log, { type: 'translation.partial', sourceId: 'src_1', text: '你' })
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_1', text: 'Hello.', side: 'source' })
  assert.equal(log.turns[0].source, 'Hello.')
  assert.equal(log.turns[0].translation, '你')
})

test('source draft keeps only the uncommitted tail', () => {
  let log = emptyTranslateLog()
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_1', text: '啦啦啦llo.', side: 'source' })
  log = reduceTranslateLog(log, { type: 'source.partial', text: '啦啦啦llo.有这种好事，我必须赶紧通知大家。' })
  assert.equal(log.sourceDraft, '有这种好事，我必须赶紧通知大家。')
})

test('translation script joins committed lines for replay', () => {
  let log = emptyTranslateLog()
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_1', text: 'hello', side: 'source' })
  log = reduceTranslateLog(log, { type: 'translation.committed', sourceId: 'src_1', text: '你好。' })
  log = reduceTranslateLog(log, { type: 'source.committed', id: 'src_2', text: 'world', side: 'source' })
  log = reduceTranslateLog(log, { type: 'translation.committed', sourceId: 'src_2', text: '世界。' })
  assert.deepEqual(translationLines(log).map(item => item.text), ['你好。', '世界。'])
  assert.equal(translationScript(log), '你好。\n世界。')
})

test('speak translation posts text without a studio voice', async () => {
  const calls = []
  const blob = await speakTranslation({
    text: '你好世界',
    url: '/api/translate/speak',
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return {
        ok: true,
        json: async () => ({ audio_base64: Buffer.from('RIFF').toString('base64') }),
      }
    },
  })
  assert.equal(calls[0].url, '/api/translate/speak')
  assert.deepEqual(JSON.parse(calls[0].init.body), { text: '你好世界' })
  assert.equal(blob.type, 'audio/wav')
})

test('pacing caption interpolates knobs without inventing numbers', () => {
  assert.equal(
    pacingCaption(
      { chunking: 'live', chunkWords: 5, maxDelayMs: 200, speed: 1.15 },
      '{chunking} · {words} · {delay} · {speed}×',
      { chunking: '边说边译' },
    ),
    '边说边译 · 5 · 200 · 1.15×',
  )
  assert.equal(
    liveTranslateSocketUrl({ protocol: 'https:', host: 'voice.example.com' }),
    'wss://voice.example.com/api/translate',
  )
})

test('playback cursor does not add a gap after every synthesizer chunk', () => {
  let cursor = 0
  cursor = schedulePlaybackCursor(0, cursor, 0.1)
  cursor = schedulePlaybackCursor(0, cursor, 0.1)
  cursor = schedulePlaybackCursor(0, cursor, 0.1)
  assert.equal(Number(cursor.toFixed(2)), 0.3)
  cursor = schedulePlaybackCursor(0.3, cursor, 0, 0.4)
  assert.equal(Number(cursor.toFixed(2)), 0.7)
  assert.equal(shouldPauseMic(0.5, cursor), true)
  assert.equal(shouldPauseMic(0.71, cursor), false)
})
