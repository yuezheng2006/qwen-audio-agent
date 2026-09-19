import test from 'node:test'
import assert from 'node:assert/strict'
import {
  STUDIO_NARROW_MAX,
  STUDIO_OVERLAY_HISTORY_QUERY,
  STUDIO_WIDE_MIN,
  capHistoryRecords,
  dropHistoryRecord,
  filterHistoryByKind,
  formatHistoryTime,
  historyKindLabel,
  isWideStudioHistory,
  mergeHistoryRecords,
  normalizeHistoryRecord,
  shouldRevealStudioHistory,
  isOverlayStudioHistory,
  speakSourceFromHistory,
  storySegmentsFromHistory,
} from '../src/studio/synthesis-history.js'

const wav = 'data:audio/wav;base64,AA=='

test('synthesis history keeps data-url records, newest first, and drops invalid audio', () => {
  assert.equal(normalizeHistoryRecord({ id: 'a', text: 'hi', url: 'https://example.com/a.wav' }), null)
  assert.equal(normalizeHistoryRecord({ id: 'a', text: '', url: wav }), null)
  const kept = capHistoryRecords([
    { id: 'new', text: '新', url: wav, createdAt: '2026-09-16T01:00:00.000Z' },
    ...Array.from({ length: 24 }, (_, index) => ({ id: `old-${index}`, text: `旧${index}`, url: wav })),
    { id: 'bad', text: '丢', url: 'https://example.com/a.wav' },
    { id: 'blob', text: '现场', url: 'blob:http://localhost/1' },
  ])
  assert.equal(kept.length, 20)
  assert.equal(kept[0].id, 'new')
  assert.equal(kept.at(-1).id, 'old-18')
  assert.deepEqual(
    mergeHistoryRecords(
      [{ id: 'live', text: '现场', url: wav }],
      [{ id: 'live', text: '重复', url: wav }, { id: 'disk', text: '磁盘', url: wav }],
    ).map(item => item.id),
    ['live', 'disk'],
  )
})

test('history timestamps stay human-readable and layout breakpoints stay aligned', () => {
  assert.equal(formatHistoryTime('21:04'), '21:04')
  assert.match(formatHistoryTime('2026-09-16T13:08:00+08:00'), /\d{2}:\d{2}/)
  assert.equal(isWideStudioHistory(1100), false)
  assert.equal(isWideStudioHistory(1101), true)
  assert.equal(shouldRevealStudioHistory(STUDIO_NARROW_MAX), false)
  assert.equal(shouldRevealStudioHistory(900), false)
  assert.equal(shouldRevealStudioHistory(STUDIO_WIDE_MIN), true)
  assert.equal(isOverlayStudioHistory(600), true)
  assert.equal(isOverlayStudioHistory(STUDIO_NARROW_MAX), true)
  assert.equal(isOverlayStudioHistory(900), true)
  assert.equal(isOverlayStudioHistory(STUDIO_WIDE_MIN), false)
  assert.equal(STUDIO_OVERLAY_HISTORY_QUERY, `(max-width: ${STUDIO_WIDE_MIN - 1}px)`)
})

test('generation history keeps kind payload and can drop a record', () => {
  const story = normalizeHistoryRecord({
    id: 'story-1',
    kind: 'story',
    text: '旁白：夜色刚落。',
    voice: '刘震云',
    url: wav,
    profileId: 'liu',
    segments: [{ id: 'n', speaker: '旁白', text: '夜色刚落。', profile_id: 'liu' }],
  })
  assert.equal(story.kind, 'story')
  assert.equal(historyKindLabel(story), '播客')
  assert.equal(historyKindLabel({ kind: 'speak' }), '单人')
  assert.deepEqual(
    filterHistoryByKind([story, { id: 'solo', kind: 'speak', text: '单人稿', url: wav }], 'story').map(item => item.id),
    ['story-1'],
  )
  assert.deepEqual(story.segments, [{ id: 'n', speaker: '旁白', text: '夜色刚落。', profileId: 'liu' }])
  assert.deepEqual(speakSourceFromHistory(story), { text: '夜色刚落。', profileId: 'liu', voice: '刘震云' })
  assert.deepEqual(storySegmentsFromHistory(story), [{ id: 'n', speaker: '旁白', text: '夜色刚落。', profileId: 'liu' }])
  assert.deepEqual(
    dropHistoryRecord([story, { id: 'keep', text: '留', url: wav }], 'story-1').map(item => item.id),
    ['keep'],
  )
})
