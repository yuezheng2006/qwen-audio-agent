import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatPreviewTime,
  previewProgressRatio,
  showVoiceAvatar,
  voiceAvatarLabel,
  voiceAvatarMark,
  voiceAvatarTone,
  voiceIdentityText,
} from '../src/voice-preview-player.js'
import { friendlyVoiceName } from '../src/voice-gallery.js'

test('formatPreviewTime pads seconds', () => {
  assert.equal(formatPreviewTime(0), '0:00')
  assert.equal(formatPreviewTime(9.9), '0:09')
  assert.equal(formatPreviewTime(65), '1:05')
  assert.equal(formatPreviewTime(NaN), '0:00')
})

test('previewProgressRatio clamps', () => {
  assert.equal(previewProgressRatio(0, 10), 0)
  assert.equal(previewProgressRatio(5, 10), 0.5)
  assert.equal(previewProgressRatio(12, 10), 1)
  assert.equal(previewProgressRatio(3, 0), 0)
})

test('voiceAvatarLabel uses one readable character', () => {
  assert.equal(voiceAvatarLabel('刘震云'), '刘')
  assert.equal(voiceAvatarLabel('罗永浩'), '罗')
  assert.equal(voiceAvatarLabel('白岩松'), '白')
  assert.equal(voiceAvatarLabel('雷军'), '雷')
  assert.equal(voiceAvatarLabel('马'), '马')
  assert.equal(voiceAvatarLabel('雪峰'), '雪')
  assert.equal(voiceAvatarLabel('峰哥复刻'), '峰')
  assert.equal(voiceAvatarLabel('刘震云·北大·降噪'), '刘')
  assert.equal(voiceAvatarLabel('MiniMax 精英青年'), '精')
  assert.equal(voiceAvatarLabel('QA 本机克隆闭环 1015'), '本')
  assert.equal(voiceAvatarLabel('Eason'), 'E')
  assert.equal(voiceAvatarLabel('Bai Yansong'), 'BY')
  assert.equal(voiceAvatarLabel('A'), 'A')
  assert.equal(voiceAvatarLabel(''), '?')
  assert.equal(voiceAvatarLabel('🔥刘震云'), '刘')
  assert.equal(voiceAvatarLabel(friendlyVoiceName({ label: '刘震云·北大·降噪' })), '刘')
  assert.deepEqual(voiceAvatarMark('刘震云'), { label: '刘', len: 1 })
  assert.equal(showVoiceAvatar('刘震云'), true)
  assert.equal(showVoiceAvatar('尚未获取音色'), false)
})

test('voiceIdentityText keeps the name beside a single-character mark', () => {
  assert.equal(voiceIdentityText('马'), '')
  assert.equal(voiceIdentityText('刘震云'), '刘震云')
  assert.equal(voiceIdentityText('清朗中文旁白'), '清朗中文旁白')
  assert.equal(voiceIdentityText('自定义音色'), '自定义音色')
  assert.equal(voiceIdentityText('Bai Yansong'), 'Bai Yansong')
})

test('voiceAvatarTone is stable and returns hsl pair', () => {
  const a = voiceAvatarTone('罗永浩')
  const b = voiceAvatarTone('罗永浩')
  assert.equal(a.from, b.from)
  assert.equal(a.to, b.to)
  assert.match(a.from, /^hsl\(\d+ \d+% \d+%\)$/)
  assert.match(a.to, /^hsl\(\d+ \d+% \d+%\)$/)
})

test('voiceAvatarTone differs across names and falls back for empty', () => {
  const a = voiceAvatarTone('马季')
  const b = voiceAvatarTone('白岩松')
  assert.notEqual(`${a.from}|${a.to}`, `${b.from}|${b.to}`)
  const empty = voiceAvatarTone('')
  assert.match(empty.from, /^hsl\(\d+ \d+% \d+%\)$/)
  assert.match(empty.to, /^hsl\(\d+ \d+% \d+%\)$/)
})
