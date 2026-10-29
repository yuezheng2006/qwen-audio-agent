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
    'focus',
    'memory',
    'models',
    'voices',
    'connection',
    'audio',
    'agent',
    'keys',
    'check',
    'resources',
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
  const memory = filterSettingsGroups('忘记')
  assert.deepEqual(memory.map(group => group.label), ['一般'])
  assert.deepEqual(memory[0].items.map(item => item.id), ['memory'])
  assert.deepEqual(filterSettingsGroups('导出')[0].items.map(item => item.id), ['memory'])

  const voice = filterSettingsGroups('音色')
  assert.deepEqual(voice.map(group => group.label), ['语音和引擎'])
  assert.deepEqual(voice[0].items.map(item => item.id), ['voices'])

  const update = filterSettingsGroups('检查更新')
  assert.equal(update.length, 1)
  assert.equal(update[0].items[0].id, 'updates')

  assert.equal(filterSettingsGroups('cursor')[0].items[0].id, 'agent')
  assert.equal(filterSettingsGroups('OpenCode')[0].items[0].id, 'agent')
  assert.equal(filterSettingsGroups('liveavatar')[0].items[0].id, 'keys')
  assert.equal(filterSettingsGroups('openai')[0].items[0].id, 'keys')
  assert.equal(filterSettingsGroups('minicpm')[0].items[0].id, 'keys')
  assert.equal(filterSettingsGroups('speech-to-speech')[0].items[0].id, 'keys')

  const empty = filterSettingsGroups('远程工作机')
  assert.deepEqual(empty, [])
})

test('settings keyboard helper walks visible items', () => {
  const items = flattenSettingsItems(filterSettingsGroups(''))
  assert.equal(adjacentSettingsId(items, 'appearance', 1), 'focus')
  assert.equal(adjacentSettingsId(items, 'appearance', -1), 'appearance')
  assert.equal(adjacentSettingsId(items, 'about', 1), 'about')
  assert.equal(adjacentSettingsId(['voices', 'audio'].map(id => ({ id })), 'voices', 1), 'audio')
})

test('settings search shortcut follows the platform', () => {
  assert.equal(settingsSearchShortcut('MacIntel'), '⌘K')
  assert.equal(settingsSearchShortcut('Win32'), 'Ctrl+K')
})

test('service names and model installation are discoverable', () => {
 for (const name of ['Fish', 'MiniMax', 'Mureka', 'ACE-Step']) assert.equal(flattenSettingsItems(filterSettingsGroups(name))[0].id, 'keys')
 for (const name of ['本地模型', '下载', 'GGUF']) assert.equal(flattenSettingsItems(filterSettingsGroups(name))[0].id, 'models')
})
