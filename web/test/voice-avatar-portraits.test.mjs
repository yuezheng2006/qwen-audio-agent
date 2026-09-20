import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { VOICE_PORTRAITS, voicePortraitFocus, voicePortraitUrl } from '../src/voice-avatar-portraits.js'
import { CURATED_CELEB_NAMES, DEMOTED_CELEB_NAMES } from '../src/voice-gallery.js'
import { CURATED_VOICE_REFERENCES } from '../src/voice-curated-catalog.js'

test('every curated celeb and style card has a local portrait file', () => {
  const names = CURATED_CELEB_NAMES.filter(name => !DEMOTED_CELEB_NAMES.includes(name))
  for (const name of names) {
    const url = voicePortraitUrl(name)
    assert.ok(url, name)
    const file = fileURLToPath(new URL(`../public${url}`, import.meta.url))
    assert.equal(existsSync(file), true, file)
  }
  for (const item of CURATED_VOICE_REFERENCES) {
    assert.ok(voicePortraitUrl(item.name), item.name)
  }
  assert.equal(voicePortraitUrl('郭德纲·划船·降噪'), VOICE_PORTRAITS['郭德纲'])
  assert.equal(voicePortraitUrl('峰哥复刻'), VOICE_PORTRAITS['峰哥'])
  assert.equal(voicePortraitUrl('峰哥亡命天涯'), VOICE_PORTRAITS['峰哥'])
  assert.equal(voicePortraitUrl('fenggetts-x'), VOICE_PORTRAITS['峰哥'])
  const fengge = fileURLToPath(new URL(`../public${VOICE_PORTRAITS['峰哥']}`, import.meta.url))
  assert.equal(existsSync(fengge), true, fengge)
  assert.equal(voicePortraitUrl('自定义音色'), '')
  assert.equal(voicePortraitFocus('张一鸣'), '50% 16%')
  assert.equal(voicePortraitFocus('赵丽蓉·包装·降噪'), '50% 40%')
  assert.equal(voicePortraitFocus('雷军'), '')
  const portraits = readFileSync(new URL('../src/VoiceAvatar.jsx', import.meta.url), 'utf8')
  assert.match(portraits, /--portrait-focus/)
  const sources = readFileSync(new URL('../public/avatars/SOURCES.md', import.meta.url), 'utf8')
  assert.match(sources, /世界互联网大会/)
  assert.match(sources, /13wbrwgrtvZzHyZXU3i7aAxjeJI/)
  assert.doesNotMatch(sources, /CEO Magazine/)
})

test('gallery and studio chrome keep inner scrolling and denser cards', () => {
  const layout = readFileSync(new URL('../src/ui/layout.css', import.meta.url), 'utf8')
  const gallery = readFileSync(new URL('../src/voice-gallery.css', import.meta.url), 'utf8')
  assert.match(layout, /#root \.voice-studio-stage/)
  assert.match(layout, /overflow-y:\s*auto/)
  assert.match(layout, /\.voice-studio-body\.voice-gallery/)
  assert.match(gallery, /\.voice-gallery-scroll/)
  assert.match(gallery, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.match(gallery, /#root \.voice-row \.voice-avatar/)
  assert.match(gallery, /:is\(#root, \[role="dialog"\]\) \.voice-avatar img/)
  const header = readFileSync(new URL('../src/conversation-header.css', import.meta.url), 'utf8')
  assert.match(header, /header-voice-choice \.voice-avatar \{[^}]*overflow: hidden/s)
  assert.match(header, /\.header-voice-choice:has\(\[aria-selected="true"\]\) \{[^}]*border-color: var\(--color-accent\)/s)
  assert.match(header, /\.header-voice-current \{[^}]*color: var\(--color-accent\)/s)
  assert.match(header, /--portrait-focus/)
  assert.match(header, /conversation-voice-confirm-actions :is\(\.ui-button, \.ui-button--primary\)/)
  assert.match(readFileSync(new URL('../src/VoiceSwitchConfirm.jsx', import.meta.url), 'utf8'), /variant="primary"/)
  assert.doesNotMatch(gallery, /\.voice-row-provider/)
  const source = readFileSync(new URL('../src/VoiceGallery.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /voice-row-provider/)
  assert.doesNotMatch(source, /voiceServiceLabel/)
  assert.doesNotMatch(source, /\$\{name\}案例/)
  assert.doesNotMatch(source, /voice-persona-badge/)
  assert.match(source, /voice-select-status/)
  assert.match(source, /我的音色/)
  assert.match(source, /收藏的音色/)
  assert.match(source, /推荐音色/)
  assert.match(source, /全部音色/)
  assert.match(source, /创建音色/)
  assert.match(gallery, /voice-row-list-featured/)
  assert.match(gallery, /border-radius: var\(--radius-pill\)/)
  const workbenchCss = readFileSync(new URL('../src/studio-workbench.css', import.meta.url), 'utf8')
  assert.match(workbenchCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
})
