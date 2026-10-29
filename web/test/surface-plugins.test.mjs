import assert from 'node:assert/strict'
import test from 'node:test'

import {
  listSurfacePlugins,
  readSurfaceEnabled,
  registerSurfacePlugin,
  surfacePluginEnabled,
  writeSurfaceEnabled,
} from '../src/surface-plugins.js'

test('surface plugins stay registered and default to a focused set', () => {
  const ids = listSurfacePlugins().map(plugin => plugin.id)
  assert.deepEqual(ids, [
    'gallery', 'design', 'clone', 'catalogue',
    'podcast', 'transcribe', 'translate', 'singing', 'library',
  ])
  const enabled = readSurfaceEnabled()
  assert.deepEqual([...enabled], ['gallery', 'design', 'clone', 'catalogue', 'podcast', 'singing', 'library'])
  assert.equal(surfacePluginEnabled('podcast', enabled), true)
  assert.equal(surfacePluginEnabled('overview', enabled), true)
})

test('focus selection plugs a capability in and out without dropping the registry', () => {
  const store = new Map()
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  }
  try {
    const withPodcast = writeSurfaceEnabled('podcast', true)
    assert.equal(withPodcast.has('podcast'), true)
    assert.equal(readSurfaceEnabled().has('gallery'), true)
    const focused = writeSurfaceEnabled('singing', false, withPodcast)
    assert.equal(focused.has('singing'), false)
    assert.equal(listSurfacePlugins().some(plugin => plugin.id === 'singing'), true)
    assert.throws(() => registerSurfacePlugin({ id: 'gallery', label: '重复' }), /已注册/)
  } finally {
    globalThis.localStorage = previous
  }
})
