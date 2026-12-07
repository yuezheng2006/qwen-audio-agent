import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDialogueScript } from '../src/studio/dialogue-script.js'

test('dialogue lines become one segment per speaker turn', () => {
  const segments = parseDialogueScript([
    '旁白：天色暗下来。',
    '安娜：我们出发吧。',
    '路上别说话。',
    '[李明] 好。',
    '',
    '普通一句没有角色。',
  ].join('\n'))
  assert.deepEqual(segments, [
    { speaker: '旁白', text: '天色暗下来。' },
    { speaker: '安娜', text: '我们出发吧。 路上别说话。' },
    { speaker: '李明', text: '好。' },
    { speaker: '旁白', text: '普通一句没有角色。' },
  ])
})

test('a clock or url is not treated as a speaker name', () => {
  const segments = parseDialogueScript('10:30 出发\nhttps://example.com')
  assert.equal(segments[0].speaker, '旁白')
  assert.match(segments[0].text, /10:30/)
})
