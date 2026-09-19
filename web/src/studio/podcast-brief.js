import { friendlyVoiceName } from '../voice-gallery.js'

export const PODCAST_MODES = [
  ['quick', '快谈'],
  ['deep', '深谈'],
  ['debate', '辩论'],
]

export function podcastHostCount(castMode, mode) {
  return mode === 'debate' || castMode === 'duo' ? 2 : 1
}

export function podcastHostsFromIds(ids, profiles, count) {
  const limit = Math.max(1, Number(count) || 1)
  return (Array.isArray(ids) ? ids : []).slice(0, limit).map((id, index) => {
    const profileId = String(id || '').trim()
    const profile = (profiles || []).find(item => item.id === profileId)
    return {
      profileId,
      speaker: profile ? friendlyVoiceName(profile) : `主持 ${index + 1}`,
    }
  }).filter(item => item.profileId)
}

export function hostIdsFromSegments(segments, count) {
  const limit = Math.max(1, Number(count) || 1)
  return [...new Set((Array.isArray(segments) ? segments : []).map(item => String(item?.profileId || '').trim()).filter(Boolean))].slice(0, limit)
}

export function canGeneratePodcastBrief({ topic, hosts, count, busy, profilesReady }) {
  if (busy || !profilesReady) return false
  if (!String(topic || '').trim()) return false
  return (hosts || []).filter(item => item.profileId).length >= Math.max(1, Number(count) || 1)
}

export function canSynthesizePodcastScript(segments) {
  return Array.isArray(segments)
    && segments.length > 0
    && segments.every(item => String(item.speaker || '').trim() && String(item.text || '').trim() && String(item.profileId || '').trim())
}
