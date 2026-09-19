/** Providers that can drive studio narration, preview, story and podcast. */

export const STUDIO_SYNTHESIS_PROVIDERS = Object.freeze(['dashscope', 'listenhub'])

export const STUDIO_SYNTHESIS_SERVICE_KEYS = Object.freeze({
  dashscope: 'DASHSCOPE_API_KEY',
  listenhub: 'LISTENHUB_API_KEY',
})

export function isStudioSynthesisProvider(provider) {
  const id = String(provider || 'dashscope').trim() || 'dashscope'
  return STUDIO_SYNTHESIS_PROVIDERS.includes(id)
}

export function isStudioReadyProfile(profile) {
  return ['ready', 'confirmed'].includes(profile?.status)
    && isStudioSynthesisProvider(profile?.provider)
}

export function hasStudioSynthesisCredential(services = {}) {
  return STUDIO_SYNTHESIS_PROVIDERS.some(id => (
    Boolean(String(services?.[STUDIO_SYNTHESIS_SERVICE_KEYS[id]] || '').trim())
    || services?.[STUDIO_SYNTHESIS_SERVICE_KEYS[id]] === true
  ))
}
