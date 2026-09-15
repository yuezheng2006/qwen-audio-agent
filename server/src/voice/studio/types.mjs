import { VOICE_PROFILE_STATUSES } from '../../../../shared/voice-profile-contract.mjs'
import { enrichVoiceProfileTraining } from '../../../../shared/voice-persona-training.mjs'

export { VOICE_PROFILE_STATUSES }

export function serializeProfile(profile) {
  if (!profile) return null
  const trained = enrichVoiceProfileTraining(profile)
  const {
    id,
    label,
    source,
    presetId,
    provider,
    runtime,
    remoteId,
    targetModel,
    status,
    error,
    createdAt,
    updatedAt,
    confirmedAt,
    favorite,
    tags,
    capabilities,
    personaId,
    styleTags,
    memoryScopes,
  } = trained
  return {
    id,
    label,
    source,
    presetId: presetId ?? null,
    provider,
    runtime: runtime || 'remote',
    capabilities: Array.isArray(capabilities)
      ? capabilities.map(String)
      : ['speech.synthesize'],
    sample_refs: [],
    targetModel: targetModel ?? null,
    status,
    error: error ?? null,
    createdAt,
    updatedAt,
    favorite: Boolean(favorite),
    tags: Array.isArray(tags) ? tags.map(String) : [],
    personaId: personaId ?? null,
    styleTags: Array.isArray(styleTags) ? styleTags.map(String) : [],
    memoryScopes: Array.isArray(memoryScopes) ? memoryScopes.map(String) : [],
    ...(confirmedAt ? { confirmedAt } : {}),
    remote_voice_id: remoteId ?? null,
  }
}
