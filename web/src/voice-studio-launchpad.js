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

export function defaultVoiceStudioView() {
  return 'overview'
}

export function resolveVoiceStudioView(requested) {
  if (requested === 'environment') return 'catalogue'
  const allowed = new Set(['overview', 'launchpad', 'gallery', 'design', 'clone', 'stories', 'dub', 'reading', 'transcribe', 'singing', 'catalogue'])
  return allowed.has(requested) ? requested : 'overview'
}
