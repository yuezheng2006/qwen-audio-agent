import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SourceChunker,
  asrLanguageHints,
  chunkBaseFor,
  countUnits,
  isGarbageFragment,
  isNoneTranslation,
  joinSpeech,
  nextSourceCut,
  resolvePacing,
} from '../../shared/live-translate.mjs'

test('pacing moves every timing knob together', () => {
  const fast = resolvePacing('fast', 'en')
  const whole = resolvePacing('whole', 'en')
  const balanced = resolvePacing('balanced', 'en')
  assert.equal(fast.chunking, 'live')
  assert.equal(fast.chunkWords, Math.round(8 * 0.6))
  assert.equal(fast.maxDelayMs, 200)
  assert.equal(fast.minChunkWords, 2)
  assert.equal(fast.speed, 1.15)
  assert.equal(fast.contextPairs, 1)
  assert.equal(whole.chunking, 'sentence')
  assert.equal(whole.chunkWords, 16)
  assert.equal(whole.maxDelayMs, 900)
  assert.equal(whole.minChunkWords, 5)
  assert.equal(whole.speed, 1)
  assert.equal(whole.contextPairs, 4)
  assert.equal(balanced.chunkWords, 10)
  assert.equal(balanced.maxDelayMs, 550)
  assert.equal(chunkBaseFor('ja'), 24)
  assert.equal(chunkBaseFor('zh-CN'), 8)
  assert.ok(resolvePacing('fast', 'ja').chunkWords > fast.chunkWords)
})

test('fast SVO cuts at the word cap without consulting a model', () => {
  const knobs = resolvePacing('fast', 'en')
  const chunker = new SourceChunker({ knobs, sourceLanguage: 'en' })
  assert.equal(countUnits('one two three four', 'en'), 4)
  assert.deepEqual(chunker.push('one two three'), [])
  const cuts = chunker.push('one two three four five six')
  assert.deepEqual(cuts.map(item => item.text), ['one two three four five'])
  assert.equal(chunker.committed.trim(), 'one two three four five')
})

test('the same transcript always cuts the same way', () => {
  const knobs = resolvePacing('fast', 'en')
  const first = new SourceChunker({ knobs, sourceLanguage: 'en' })
  const second = new SourceChunker({ knobs, sourceLanguage: 'en' })
  const transcript = 'Hello, world. Next words arrive later today maybe'
  assert.deepEqual(first.push(transcript), second.push(transcript))
})

test('hard punctuation cuts once the minimum fragment is worth a seam', () => {
  const knobs = resolvePacing('fast', 'en')
  const cut = nextSourceCut('Hello, world. trailing', {
    knobs,
    sourceLanguage: 'en',
  })
  assert.equal(cut.trim(), 'Hello, world.')
})

test('live cuts take the first sentence, not the last period', () => {
  const knobs = resolvePacing('balanced', 'zh-CN')
  const spoken = '有这种好事，我必须赶紧通知大家。看它的效果到底怎么样？牛奶'
  const first = nextSourceCut(spoken, { knobs, sourceLanguage: 'zh-CN' })
  assert.equal(first, '有这种好事，我必须赶紧通知大家。')
  const chunker = new SourceChunker({ knobs, sourceLanguage: 'zh-CN' })
  const cuts = chunker.push(spoken, { endOfTurn: true })
  assert.deepEqual(cuts.map(item => item.text), [
    '有这种好事，我必须赶紧通知大家。',
    '看它的效果到底怎么样？',
    '牛奶',
  ])
})

test('whole turn holds a long clause until end of turn', () => {
  const knobs = resolvePacing('whole', 'en')
  const chunker = new SourceChunker({ knobs, sourceLanguage: 'en' })
  const spoken = 'one two three four five six seven eight nine ten eleven'
  assert.deepEqual(chunker.push(spoken), [])
  const flushed = chunker.push(spoken, { endOfTurn: true })
  assert.equal(flushed.length, 1)
  assert.equal(flushed[0].text, spoken)
  assert.equal(flushed[0].final, true)
})

test('Chinese units are characters and NONE translations are rejected', () => {
  assert.equal(countUnits('你好世界我们一起走走', 'zh-CN'), 10)
  assert.equal(isNoneTranslation('NONE'), true)
  assert.equal(isNoneTranslation('无'), true)
  assert.equal(isNoneTranslation('hello'), false)
})

test('rewritten ASR hypotheses do not replay committed cuts', () => {
  const knobs = resolvePacing('fast', 'en')
  const chunker = new SourceChunker({ knobs, sourceLanguage: 'en' })
  const first = chunker.push('one two three four five six')
  assert.deepEqual(first.map(item => item.text), ['one two three four five'])
  assert.deepEqual(chunker.push('excuse me can you tell me how'), [])
  const flushed = chunker.push('excuse me can you tell me how to get there', { endOfTurn: true })
  assert.ok(flushed.length >= 1)
  assert.match(flushed.map(item => item.text).join(' '), /excuse me/)
  assert.equal(flushed.some(item => item.text.includes('one two')), false)
})

test('stuttered ASR fragments and language hints stay deterministic', () => {
  assert.equal(isGarbageFragment('不拉不不不'), true)
  assert.equal(isGarbageFragment('不不不不不不。'), true)
  assert.equal(isGarbageFragment('啦啦啦'), true)
  assert.equal(isGarbageFragment('啦啦啦llo'), true)
  assert.equal(isGarbageFragment('Excuse me, can you tell me how'), false)
  assert.equal(isGarbageFragment('你好'), false)
  assert.deepEqual(asrLanguageHints('en'), ['en'])
  assert.deepEqual(asrLanguageHints('zh-CN'), ['zh'])
  assert.deepEqual(asrLanguageHints('auto'), ['zh', 'en'])
  assert.equal(joinSpeech(['不好意思', '你能告诉我怎么走吗'], 'zh-CN'), '不好意思你能告诉我怎么走吗')
  assert.equal(joinSpeech(['excuse me', 'how do I get there'], 'en'), 'excuse me how do I get there')
})
