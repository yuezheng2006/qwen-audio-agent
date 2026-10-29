import { buildLocalGenerateBody } from './local-model-api.js'

// Use the actual synthesis request, not presentation-only fields such as file names.
export function localPreviewIdentity(model, draft) {
  if (!model || !draft) return ''
  try {
    return JSON.stringify([model.id, buildLocalGenerateBody(model, draft)])
  } catch {
    // Incomplete drafts have no playable result, but must remain editable.
    return ''
  }
}

export async function generateCurrentPreview({ identity, generate, isCurrent, publish }) {
  const blob = await generate()
  if (!isCurrent(identity)) return false
  publish(blob)
  return true
}
