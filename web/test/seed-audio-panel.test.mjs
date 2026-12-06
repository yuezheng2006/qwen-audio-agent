import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { SEED_AUDIO_BENCHMARKS } from '../../shared/seed-audio-benchmarks.mjs'

test('Seed Audio benchmark catalogue covers the three selected public evaluation dimensions', () => {
  assert.deepEqual(SEED_AUDIO_BENCHMARKS.map(item => item.id), ['zh-layered-ad', 'en-scene-audio', 'zh-timestamp-dialogue'])
  assert(SEED_AUDIO_BENCHMARKS.every(item => item.title && item.dimension && item.expected && item.prompt))
  assert.match(SEED_AUDIO_BENCHMARKS[2].prompt, /\[1\.0s:3\.0s\]/)
})

test('GUI provides single-case and full-suite execution plus listening and download output', async () => {
  const [panel, navigation] = await Promise.all([
    readFile(new URL('../src/SeedAudioPanel.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/studio/MediaPanel.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(panel, /media\/seed-audio/)
  assert.match(panel, /运行全部用例/)
  assert.match(panel, /<audio controls/)
  assert.match(panel, /下载 WAV/)
  assert.match(navigation, /Seed Audio 评测/)
})
