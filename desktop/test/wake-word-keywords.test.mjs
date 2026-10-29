import assert from 'node:assert/strict'
import test from 'node:test'
import { compileWakeWordKeywords } from '../src/wake-word/keywords.mjs'
import { normalizeWakeWordPhrases, normalizeWakeWordThreshold, normalizeWakeWordKeywordThresholds, normalizeWakeWordMaxActivePaths } from '../../shared/wake-word-config.mjs'
import { parseSettings, updateSettingsContent } from '../src/settings-config.mjs'

const tokens = 'n 0\nǐ 1\nh 2\nǎo 3\nq 4\niān 5\nw 6\nèn 7\nx 8\niǎo 9\nài 10\nt 11\nóng 12\nué 13\nHH 14\nEY1 15\nS 16\nIH1 17\nR 18\nIY0 19\n'
test('compiles Chinese and English with real model token validation', () => {
  assert.equal(compileWakeWordKeywords('你好千问,小爱同学,Hey Siri', {
    tokens, lexicon: 'HEY HH EY1\nSIRI S IH1 R IY0\n',
  }), 'n ǐ h ǎo q iān w èn @你好千问\nx iǎo ài t óng x ué @小爱同学\nHH EY1 S IH1 R IY0 @Hey_Siri\n')
  assert.throws(() => compileWakeWordKeywords('Unknown name', { tokens }), /未收录/)
  assert.throws(() => compileWakeWordKeywords('你好千问', { tokens: 'n 0' }), /模型词表/)
})

test('normalizes lists and rejects keyword-control injection and invalid thresholds', () => {
  assert.equal(normalizeWakeWordPhrases('你好千问\n小爱同学，你好千问'), '你好千问,小爱同学')
  for (const value of ['', '你好 #0.01', '你好 @注入', 'a', '1,2', ','.repeat(5)]) {
    assert.throws(() => normalizeWakeWordPhrases(value))
  }
  for (const threshold of [NaN, Infinity, -1, 0, 1, 'wrong']) assert.throws(() => normalizeWakeWordThreshold(threshold))
})

test('custom wake phrases survive client-only settings persistence', () => {
  const content = updateSettingsContent('DASHSCOPE_API_KEY=untouched\n', {
    wakeWordPhrases: '你好千问\nHey Siri', wakeWordThreshold: 0.4, wakeWordEnabled: true,
  }, { scope: 'client' })
  const settings = parseSettings(content, {})
  assert.equal(settings.wakeWordPhrases, '你好千问,Hey Siri')
  assert.equal(settings.wakeWordThreshold, 0.4)
  assert.equal(settings.wakeWordEnabled, true)
  assert.ok(!content.includes('DASHSCOPE_API_KEY'), 'client preferences must not persist Gateway credentials')
})

test('per-phrase thresholds compile only onto their own keyword', () => {
  const output = compileWakeWordKeywords('你好千问,Hey Siri', {
    tokens, lexicon: 'HEY HH EY1\nSIRI S IH1 R IY0\n', keywordThresholds: '你好千问=0.1',
  })
  assert.equal(output, 'n ǐ h ǎo q iān w èn #0.1 @你好千问\nHH EY1 S IH1 R IY0 @Hey_Siri\n')
  assert.equal(normalizeWakeWordKeywordThresholds('Hey Siri=0.3\n你好千问=0.1', '你好千问,Hey Siri'), '你好千问=0.1,Hey Siri=0.3')
  for (const invalid of ['你好千问=', '你好千问=0', '你好千问=NaN', '你好千问=0.1=0.2', '小爱同学=0.2', '你好千问=0.1,你好千问=0.2', '你好千问 @注入=0.2']) {
    assert.throws(() => normalizeWakeWordKeywordThresholds(invalid))
  }
  for (const count of [0, 33, 1.5, NaN, 'wrong']) assert.throws(() => normalizeWakeWordMaxActivePaths(count))
})

test('advanced wake settings persist and preserve conservative defaults', () => {
  const defaults = parseSettings('', {})
  assert.equal(defaults.wakeWordMaxActivePaths, 4)
  assert.equal(defaults.wakeWordDualStream, false)
  assert.equal(defaults.wakeWordKeywordThresholds, '')
  const content = updateSettingsContent('', {
    wakeWordPhrases: '你好千问,Hey Siri', wakeWordKeywordThresholds: '你好千问=0.1,Hey Siri=0.3',
    wakeWordMaxActivePaths: 16, wakeWordDualStream: true,
  }, { scope: 'client' })
  const parsed = parseSettings(content, {})
  assert.equal(parsed.wakeWordKeywordThresholds, '你好千问=0.1,Hey Siri=0.3')
  assert.equal(parsed.wakeWordMaxActivePaths, 16)
  assert.equal(parsed.wakeWordDualStream, true)
})
