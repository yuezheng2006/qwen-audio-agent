import assert from 'node:assert/strict'
import test from 'node:test'
import { PlaybackPositions } from '../src/realtime/playback-position.js'

test('counts rendered audio only, excluding queued audio and buffering gaps', () => {
  const positions = new PlaybackPositions()
  positions.schedule('a', 10, 1)
  positions.schedule('a', 13, 2)
  positions.schedule('b', 16, 1)
  assert.equal(positions.playedMs('a', 9), 0)
  assert.equal(positions.playedMs('a', 10.5), 500)
  assert.equal(positions.playedMs('a', 12), 1000)
  assert.equal(positions.playedMs('a', 14), 2000)
  assert.equal(positions.playedMs('b', 14), 0)
  assert.equal(positions.playedMs('a', 100), 3000)
  positions.delete('a')
  assert.equal(positions.playedMs('a', 100), undefined)
  positions.clear()
  assert.equal(positions.playedMs('b', 100), undefined)
})

test('a suspended audio clock cannot advance the reported position', () => {
  const positions = new PlaybackPositions()
  positions.schedule('a', 0, 10)
  assert.equal(positions.playedMs('a', 2), 2000)
  assert.equal(positions.playedMs('a', 2), 2000)
  assert.equal(positions.playedMs('a', undefined), undefined)
})
