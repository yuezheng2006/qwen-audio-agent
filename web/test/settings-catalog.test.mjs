import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_SETTINGS_PAGE,
  SETTINGS_GROUPS,
  adjacentSettingsId,
  filterSettingsGroups,
  flattenSettingsItems,
  settingsSearchShortcut,
} from '../src/settings-catalog.js'

test('settings catalog starts on appearance and only lists real pages', () => {
  const ids = flattenSettingsItems().map(item => item.id)
  assert.equal(DEFAULT_SETTINGS_PAGE, 'appearance')
  assert.equal(SETTINGS_GROUPS[0].label, '一般')
  assert.equal(SETTINGS_GROUPS[0].items[0].id, 'appearance')
  assert.deepEqual(ids, [
    'appearance',
    'voices',
    'connection',
    'audio',
    'agent',
    'keys',
    'permissions',
    'storage',
    'network',
    'updates',
    'privacy',
    'logs',
    'about',
  ])
  assert.equal(ids.includes('remote-worker'), false)
  assert.equal(ids.includes('llm-skills'), false)
})

test('settings search filters pane-2 items by label and keywords', () => {
  const voice = filterSettingsGroups('音色')
  assert.deepEqual(voice.map(group => group.label), ['语音和引擎'])
  assert.deepEqual(voice[0].items.map(item => item.id), ['voices'])

  const update = filterSettingsGroups('检查更新')
  assert.equal(update.length, 1)
  assert.equal(update[0].items[0].id, 'updates')

  const empty = filterSettingsGroups('远程工作机')
  assert.deepEqual(empty, [])
})

test('settings keyboard helper walks visible items', () => {
  const items = flattenSettingsItems(filterSettingsGroups(''))
  assert.equal(adjacentSettingsId(items, 'appearance', 1), 'voices')
  assert.equal(adjacentSettingsId(items, 'appearance', -1), 'appearance')
  assert.equal(adjacentSettingsId(items, 'about', 1), 'about')
  assert.equal(adjacentSettingsId(['voices', 'audio'].map(id => ({ id })), 'voices', 1), 'audio')
})

test('settings search shortcut follows the platform', () => {
  assert.equal(settingsSearchShortcut('MacIntel'), '⌘K')
  assert.equal(settingsSearchShortcut('Win32'), 'Ctrl+K')
})
