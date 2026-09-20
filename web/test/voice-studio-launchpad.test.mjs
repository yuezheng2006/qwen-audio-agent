import assert from 'node:assert/strict'
import test from 'node:test'
import {
  VOICE_STUDIO_TILES,
  defaultVoiceStudioView,
  mediaFormFromView,
  podcastFormFromView,
  readStoredStudioView,
  resolveMediaForm,
  resolvePodcastForm,
  resolveVoiceStudioView,
} from '../src/voice-studio-launchpad.js'

test('launchpad includes live gallery, clone, and story tiles', () => {
  const live = VOICE_STUDIO_TILES.filter(item => item.status === 'live').map(item => item.id)
  assert.deepEqual(live, ['gallery', 'clone', 'design', 'dub', 'audio-transcription', 'translate', 'audiobook', 'multi-story', 'song-creation'])
  const gallery = VOICE_STUDIO_TILES.find(item => item.id === 'gallery')
  assert.equal(gallery.blurb, '试听声音，并选它来和助手聊天')
  assert.ok(VOICE_STUDIO_TILES.some(item => item.id === 'engines' && item.status === 'jump'))
  assert.ok(VOICE_STUDIO_TILES.some(item => item.status === 'soon'))
})

test('voice studio view defaults and resolves safely', () => {
  assert.equal(defaultVoiceStudioView(), 'overview')
  assert.equal(readStoredStudioView(), '')
  assert.equal(resolveVoiceStudioView('gallery'), 'gallery')
  assert.equal(resolveVoiceStudioView('stories'), 'podcast')
  assert.equal(resolveVoiceStudioView('launchpad'), 'podcast')
  assert.equal(resolveVoiceStudioView('catalogue'), 'catalogue')
  assert.equal(resolveVoiceStudioView('reading'), 'podcast')
  assert.equal(resolveVoiceStudioView('podcast'), 'podcast')
  assert.equal(resolveVoiceStudioView('design'), 'design')
  assert.equal(resolveVoiceStudioView('transcribe'), 'transcribe')
  assert.equal(resolveVoiceStudioView('dub'), 'transcribe')
  assert.equal(resolveVoiceStudioView('translate'), 'translate')
  assert.equal(resolveVoiceStudioView('singing'), 'singing')
  assert.equal(VOICE_STUDIO_TILES.find(item => item.id === 'audiobook').view, 'podcast')
  assert.equal(resolveVoiceStudioView('nope'), 'overview')
  assert.equal(podcastFormFromView('launchpad'), 'solo')
  assert.equal(podcastFormFromView('stories'), 'show')
  assert.equal(podcastFormFromView('reading'), 'book')
  assert.equal(resolvePodcastForm('podcast', 'show'), 'show')
  assert.equal(resolvePodcastForm('stories', 'solo'), 'show')
  assert.equal(mediaFormFromView('dub'), 'dub')
  assert.equal(mediaFormFromView('transcribe'), 'transcribe')
  assert.equal(resolveMediaForm('dub', 'transcribe'), 'dub')
  assert.equal(resolveMediaForm('gallery', 'dub'), 'dub')
  assert.equal(resolveMediaForm('transcribe', 'dub'), 'transcribe')
})
