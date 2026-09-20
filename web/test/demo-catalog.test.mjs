import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { DEMO_SCENARIOS, demoAssetUrl } from '../src/demo-catalog.js'

test('demo scenarios cover every workspace with real bundled assets and explicit execution boundaries', () => {
  assert.equal(new Set(DEMO_SCENARIOS.map(item => item.id)).size, DEMO_SCENARIOS.length)
  for (const view of ['conversation', 'library', 'launchpad', 'gallery', 'design', 'clone', 'stories', 'reading', 'transcribe', 'translate', 'dub', 'catalogue']) assert.ok(DEMO_SCENARIOS.some(item => item.target === view), view)
  for (const scenario of DEMO_SCENARIOS) {
    assert.ok(scenario.requirement && scenario.expected && scenario.steps.length >= 2)
    for (const file of scenario.files) {
      const path = new URL(`../public${demoAssetUrl(file.path)}`, import.meta.url)
      assert.ok(statSync(path).size > 0, file.path)
    }
  }
  assert.match(DEMO_SCENARIOS.find(item => item.id === 'clone').expected, /不提供真人/)
  assert.match(DEMO_SCENARIOS.find(item => item.id === 'models').expected, /不自动下载/)
  assert.throws(() => demoAssetUrl('../config.env'))
  assert.throws(() => demoAssetUrl('text/../../config.env'))
})

test('demo audio video and subtitles contain real media with bounded matching timestamps', () => {
  const media = name => readFileSync(new URL(`../public/demos/lingora/media/${name}`, import.meta.url))
  assert.equal(media('voice-agent-demo.wav').toString('ascii', 0, 4), 'RIFF')
  assert.equal(media('voice-agent-demo.wav').toString('ascii', 8, 12), 'WAVE')
  assert.equal(media('voice-agent-demo.mp4').toString('ascii', 4, 8), 'ftyp')
  const srt = media('subtitles.srt').toString('utf8')
  const stamps = [...srt.matchAll(/(\d\d):(\d\d):(\d\d),(\d{3}) --> (\d\d):(\d\d):(\d\d),(\d{3})/g)].map(m => [1,5].map(i => (+m[i] * 3600 + +m[i+1] * 60 + +m[i+2]) * 1000 + +m[i+3]))
  assert.ok(stamps.length >= 3)
  stamps.forEach(([start, end], index) => { assert.ok(end > start); assert.ok(start >= (stamps[index-1]?.[1] || 0)) })
  assert.ok(stamps.at(-1)[1] < 35000)
  const zip = readFileSync(new URL('../public/demos/lingora/lingora-demo-kit.zip', import.meta.url))
  assert.equal(zip.toString('ascii', 0, 2), 'PK')
})

test('demo registration reference totals agree with the supplied CSV rather than record counts', () => {
  const csv = readFileSync(new URL('../public/demos/lingora/text/03-qinghe-registrations.csv', import.meta.url), 'utf8')
  const rows = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(','))
  const confirmed = rows.filter(row => row[4] === '已确认')
  assert.equal(rows.length, 8)
  assert.equal(confirmed.length, 6)
  assert.equal(confirmed.reduce((sum, row) => sum + Number(row[3]), 0), 10)
  assert.equal(confirmed.reduce((sum, row) => sum + Number(row[6]), 0), 160)
  assert.equal(rows.filter(row => row[4] === '待付款').reduce((sum, row) => sum + Number(row[6]), 0), 0)
})

test('demo beginner route starts with workbench listening and transcription while preserving action contracts', () => {
  assert.equal(DEMO_SCENARIOS.length, 14)
  assert.deepEqual(DEMO_SCENARIOS.slice(0, 3).map(item => item.id), ['workbench', 'library', 'transcription'])
  assert.deepEqual(DEMO_SCENARIOS.filter(item => item.recommended).map(item => item.id), ['workbench', 'library', 'transcription'])
  for (const item of DEMO_SCENARIOS) {
    assert.equal(typeof item.summary, 'string')
    assert.ok(item.summary.length > 10)
    assert.match(item.duration, /^约\d+分钟$/)
    assert.ok(['入门', '进阶'].includes(item.difficulty))
    assert.equal(typeof item.recommended, 'boolean')
    assert.ok(item.fallback.length > 10)
  }
  const workbench = DEMO_SCENARIOS[0]
  assert.equal(workbench.target, 'launchpad')
  assert.equal(workbench.appendFile, 'text/07-qinghe-narration.txt')
  assert.equal(DEMO_SCENARIOS.find(item => item.id === 'conversation').files[0].path, 'text/03-qinghe-registrations.csv')
  const design = DEMO_SCENARIOS.find(item => item.id === 'design')
  assert.match(design.steps[1], /创建并保存/)
  assert.match(design.steps[2], /审核.*试听/)
  assert.match(DEMO_SCENARIOS.find(item => item.id === 'conversation').steps[0], /无需解压/)
  assert.match(DEMO_SCENARIOS.find(item => item.id === 'files').steps[1], /不会自动导入/)
})
