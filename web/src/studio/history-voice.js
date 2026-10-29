import { friendlyVoiceName } from '../voice-gallery.js'

// A saved identity must never silently resolve to another voice.
export function resolveHistoryVoice(profiles, source) {
  if (source?.profileId) return profiles.find(profile => profile.id === source.profileId) || null
  const matches = profiles.filter(profile => friendlyVoiceName(profile) === source?.voice)
  return matches.length === 1 ? matches[0] : null
}
