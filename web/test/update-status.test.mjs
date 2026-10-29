import assert from 'node:assert/strict'
import test from 'node:test'
import {
  friendlyUpdateError,
  initialUpdateState,
  updaterButtonState,
  updaterStatusText,
} from '../src/update-status.js'
import { APP_RAIL_CORE, APP_RAIL_FOOTER, APP_RAIL_VERTICALS, conversationMicChromeVisible, railItemIsActive } from '../src/app-rail.js'

test('initial state carries the current version and idle phase', () => {
  assert.deepEqual(initialUpdateState('1.2.0'), {
    phase: 'idle',
    currentVersion: '1.2.0',
    updateVersion: '',
    percent: 0,
    message: '',
  })
})

test('friendly errors map known failure modes to actionable text', () => {
  assert.equal(
    friendlyUpdateError(new Error('Cannot find latest-mac.yml in the release')),
    '暂未发布可用于自动更新的版本',
  )
  assert.equal(
    friendlyUpdateError(new Error('HttpError: 404 Not Found')),
    '暂未发布可用于自动更新的版本',
  )
  assert.equal(
    friendlyUpdateError(new Error('net::ERR_CONNECTION_REFUSED')),
    '网络连接失败，请稍后重试',
  )
  assert.equal(
    friendlyUpdateError(new Error('Could not get code signature for running application')),
    '当前安装包未签名，无法自动更新',
  )
  assert.equal(friendlyUpdateError(null), '检查更新失败')
})

test('status text follows the update lifecycle', () => {
  const base = initialUpdateState('1.1.1')
  assert.equal(updaterStatusText(base), '1.1.1')
  assert.equal(updaterStatusText({ ...base, phase: 'checking' }), '1.1.1 · 正在检查更新…')
  assert.equal(
    updaterStatusText({ ...base, phase: 'downloaded', updateVersion: '1.2.0' }),
    '新版本 1.2.0 已就绪',
  )
  assert.deepEqual(updaterButtonState(base), { label: '检查更新', action: 'check', disabled: false })
  assert.deepEqual(updaterButtonState({ ...base, phase: 'downloaded' }), {
    label: '重启更新',
    action: 'install',
    disabled: false,
  })
})

test('rail keeps agent home first and parks verticals off the home grid', () => {
  assert.deepEqual(APP_RAIL_CORE.map(item => item.id), ['home', 'conversation'])
  assert.ok(APP_RAIL_VERTICALS.some(item => item.id === 'podcast'))
  assert.ok(!APP_RAIL_VERTICALS.some(item => ['launchpad', 'reading', 'stories', 'dub'].includes(item.id)))
  assert.ok(!APP_RAIL_CORE.some(item => ['dub', 'reading', 'stories', 'transcribe'].includes(item.id)))
  assert.deepEqual(APP_RAIL_FOOTER.map(item => item.id), ['library', 'settings'])
  assert.equal(railItemIsActive('home', { showVoiceStudio: true, studioView: 'overview' }), true)
  assert.equal(railItemIsActive('conversation', { showVoiceStudio: false, showDomainLibrary: false, showSettings: false }), true)
  assert.equal(railItemIsActive('podcast', { showVoiceStudio: true, studioView: 'podcast' }), true)
  assert.equal(conversationMicChromeVisible({ showVoiceStudio: true, studioView: 'translate' }), false)
  assert.equal(conversationMicChromeVisible({
    showVoiceStudio: false,
    showDomainLibrary: false,
    showSettings: false,
  }), true)
  assert.deepEqual(APP_RAIL_VERTICALS.map(item => item.label), [
    '播客', '声音库', '声音设计', '声音克隆', '转录', '翻译', '歌曲', '模型与配置',
  ])
})
