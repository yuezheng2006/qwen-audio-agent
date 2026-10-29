import assert from 'node:assert/strict'
import test from 'node:test'
import { level2Turn, level3Stance, level4Floor } from '../src/voice/cascade/dialogue-level.mjs'

test('L2 keeps listening on an unfinished turn and handles pause without a model', () => {
  assert.equal(level2Turn({ turnComplete: false }).act, 'listen')
  assert.equal(level2Turn({ turnComplete: false }).callModel, false)
  assert.deepEqual(level2Turn({ utterance: '等一下' }), { level: 'L2', act: 'pause', callModel: false })
  assert.equal(level2Turn({ utterance: '不用了' }).act, 'cancel')
  assert.equal(level2Turn({ utterance: '最好下午出发', turnComplete: true }).act, 'amend')
  assert.equal(level2Turn({ utterance: '帮我订明天的票', turnComplete: true }).callModel, true)
})

test('L3 gives the same sentence a different stance for persona and situation', () => {
  const utterance = '帮我看看这个'
  const review = level3Stance({ persona: 'fengge', utterance })
  const critique = level3Stance({ persona: 'luoyonghao', utterance })
  const task = level3Stance({ persona: 'default', situation: '办事', utterance })
  assert.equal(review.situation, '生活复盘')
  assert.equal(critique.situation, '产品评审')
  assert.match(review.instruction, /先接住情绪/)
  assert.match(critique.instruction, /先给立场/)
  assert.notEqual(review.instruction, critique.instruction)
  assert.match(task.instruction, /先确认要做的事/)
  assert.equal(level3Stance({ persona: 'fengge', situation: '产品评审', utterance }).situation, '产品评审')
})

test('L4 stays silent for someone else and withholds another person\'s knowledge', () => {
  const quiet = level4Floor({
    utterance: '问罗永浩这个方案行不行',
    participants: [{ id: 'luo', name: '罗永浩', role: 'other' }],
  })
  assert.equal(quiet.speak, false)
  assert.equal(quiet.reason, 'not_addressed')
  const held = level4Floor({
    utterance: '罗永浩的报价是多少',
    privateFacts: [{ owner: 'luoyonghao', fact: '报价' }],
  })
  assert.equal(held.speak, true)
  assert.equal(held.reason, 'withhold')
  assert.match(held.reply, /不替他说/)
  assert.equal(level4Floor({ utterance: '帮我看看这个' }).reason, 'addressed')
})
