// Only 雷军 stays as a fallback card when no local clone is visible.
// Other style-only references are omitted so the gallery lists selectable voices.
export const CURATED_VOICE_REFERENCES = Object.freeze([
  { id: 'style-lei-jun', name: '雷军', style: '清晰、亲和、发布会表达', source: '需本人授权样本' },
])

export function filterCuratedVoiceReferences(query = '', { hideNames = [] } = {}) {
  const needle = String(query || '').trim().toLowerCase()
  const hidden = new Set(
    (Array.isArray(hideNames) ? hideNames : [])
      .map(name => String(name || '').trim())
      .filter(Boolean),
  )
  return CURATED_VOICE_REFERENCES.filter(item => {
    if (hidden.has(item.name)) return false
    if (!needle) return true
    return `${item.name} ${item.style}`.toLowerCase().includes(needle)
  })
}
