import { VOICE_WORKFLOWS } from '../../shared/voice-workflows.mjs'

/** UI projection of the shared workflow catalog. Execution stays in adapters. */
export const VOICE_STUDIO_TILES = VOICE_WORKFLOWS.map(workflow => ({
  id: workflow.id.replace('voice-', '').replace('video-dubbing', 'dub').replace('multi-voice-story', 'stories').replace('model-catalogue', 'engines'),
  title: workflow.title,
  blurb: workflow.description,
  status: workflow.status === 'planned' ? 'soon' : workflow.status === 'settings' ? 'jump' : 'live',
  ...(workflow.view ? { view: workflow.view } : {}),
  ...(workflow.jump ? { jump: workflow.jump } : {}),
}))

export const PODCAST_FORMS = ['solo', 'show', 'book']

export function defaultVoiceStudioView() {
  return 'overview'
}

export function podcastFormFromView(requested) {
  if (requested === 'launchpad') return 'solo'
  if (requested === 'stories') return 'show'
  if (requested === 'reading') return 'book'
  return ''
}

export function resolveVoiceStudioView(requested) {
  if (requested === 'environment') return 'catalogue'
  if (podcastFormFromView(requested) || requested === 'podcast') return 'podcast'
  const allowed = new Set(['overview', 'gallery', 'design', 'clone', 'dub', 'transcribe', 'translate', 'singing', 'catalogue'])
  return allowed.has(requested) ? requested : 'overview'
}

export function resolvePodcastForm(requested, stored) {
  const fromView = podcastFormFromView(requested)
  if (fromView) return fromView
  if (PODCAST_FORMS.includes(stored)) return stored
  return 'solo'
}

const STUDIO_VIEW_KEY = 'lingora.studio.view'
const PODCAST_FORM_KEY = 'lingora.podcast.form'

export function readStoredStudioView() {
  try {
    const value = globalThis.sessionStorage?.getItem(STUDIO_VIEW_KEY)
    return value ? resolveVoiceStudioView(value) : ''
  } catch {
    return ''
  }
}

export function writeStoredStudioView(view) {
  try {
    globalThis.sessionStorage?.setItem(STUDIO_VIEW_KEY, resolveVoiceStudioView(view))
  } catch {
    // private mode
  }
}

export function readStoredPodcastForm() {
  try {
    const value = globalThis.sessionStorage?.getItem(PODCAST_FORM_KEY)
    return PODCAST_FORMS.includes(value) ? value : ''
  } catch {
    return ''
  }
}

export function writeStoredPodcastForm(form) {
  try {
    const resolved = PODCAST_FORMS.includes(form) ? form : 'solo'
    globalThis.sessionStorage?.setItem(PODCAST_FORM_KEY, resolved)
  } catch {
    // private mode
  }
}
