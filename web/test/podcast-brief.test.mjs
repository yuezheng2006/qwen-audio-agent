import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canGeneratePodcastBrief,
  canSynthesizePodcastScript,
  hostIdsFromSegments,
  podcastHostCount,
  podcastHostsFromIds,
} from '../src/studio/podcast-brief.js'

test('podcast brief needs a topic and the right number of hosts', () => {
  assert.equal(podcastHostCount('solo', 'quick'), 1)
  assert.equal(podcastHostCount('solo', 'debate'), 2)
  assert.equal(podcastHostCount('duo', 'quick'), 2)
  const profiles = [{ id: 'liu', label: '刘震云·北大·降噪' }, { id: 'luo', label: '罗永浩' }]
  assert.deepEqual(podcastHostsFromIds(['liu', 'luo'], profiles, 2), [
    { profileId: 'liu', speaker: '刘震云' },
    { profileId: 'luo', speaker: '罗永浩' },
  ])
  assert.equal(canGeneratePodcastBrief({
    topic: '人工智能',
    hosts: podcastHostsFromIds(['liu'], profiles, 1),
    count: 1,
    busy: false,
    profilesReady: true,
  }), true)
  assert.equal(canGeneratePodcastBrief({
    topic: '人工智能',
    hosts: podcastHostsFromIds(['liu'], profiles, 2),
    count: 2,
    busy: false,
    profilesReady: true,
  }), false)
  assert.equal(canSynthesizePodcastScript([{ speaker: '刘震云', text: '开场。', profileId: 'liu' }]), true)
  assert.equal(canSynthesizePodcastScript([{ speaker: '刘震云', text: '', profileId: 'liu' }]), false)
  assert.deepEqual(hostIdsFromSegments([{ profileId: 'liu' }, { profileId: 'luo' }, { profileId: 'liu' }], 2), ['liu', 'luo'])
})
