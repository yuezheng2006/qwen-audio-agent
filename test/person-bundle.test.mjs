import assert from 'node:assert/strict'
import test from 'node:test'
import { extractPersonaTraits } from '../shared/persona-traits.mjs'
import {
  PERSON_BUNDLE_KIND,
  createPersonBundle,
  parsePersonBundle,
  personIdFromName,
  voiceMarkdownFromTraits,
} from '../shared/person-bundle.mjs'

const SAMPLE = `
# 雷军｜语音运行切片

## 身份卡

- 科技企业家，小米集团创始人。
- 核心气质：真诚亲和、方法清晰。

## 经历

- 曾长期任职金山。
- 后来创办小米。

## 表达DNA

- 语速中等偏快，亲切自然。
- 复杂问题用三四个短段推进。

## 决策启发式

- 先判断趋势与时机，再谈拼命。
`

test('extracts biography and style from a nuwa voice slice', () => {
  const traits = extractPersonaTraits(SAMPLE)
  assert.ok(traits.identity.some(item => /小米/.test(item)))
  assert.ok(traits.biography.some(item => /金山/.test(item)))
  assert.ok(traits.style.some(item => /语速/.test(item)))
  assert.ok(traits.heuristics.some(item => /趋势/.test(item)))
})

test('person bundle is portable and rejects secrets', () => {
  const bundle = createPersonBundle({
    person: { displayName: '雷军' },
    markdown: SAMPLE,
    voice: { label: '雷军·演讲', memoryScopes: ['user'] },
    now: new Date('2026-09-21T00:00:00.000Z'),
  })
  assert.equal(bundle.kind, PERSON_BUNDLE_KIND)
  assert.equal(bundle.person.id, personIdFromName('雷军'))
  assert.ok(bundle.traits.style.length)
  const roundtrip = parsePersonBundle(JSON.stringify(bundle))
  assert.equal(roundtrip.person.displayName, '雷军')
  assert.match(voiceMarkdownFromTraits(roundtrip), /身份卡/)
  assert.throws(
    () => createPersonBundle({
      person: { id: 'demo', displayName: 'demo' },
      memory: { documents: [{ scope: 'user', content: 'DASHSCOPE_API_KEY=sk-live-abcdefghijklmnopqrstuvwxyz' }] },
    }),
    /密钥/,
  )
})
