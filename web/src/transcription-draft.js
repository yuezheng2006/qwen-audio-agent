export const TRANSCRIPTION_DRAFT_KEY = 'lingora.transcription-draft.v1'
const MAX_BYTES = 2 * 1024 * 1024

export function readTranscriptionDraft(storage) {
  try {
    const raw = storage.getItem(TRANSCRIPTION_DRAFT_KEY)
    if (!raw) return { draft: null, error: '' }
    if (new Blob([raw]).size > MAX_BYTES) throw new Error('too large')
    const draft = JSON.parse(raw)
    if (draft.version !== 1 || typeof draft.completed?.id !== 'string' || (draft.completed.filename != null && typeof draft.completed.filename !== 'string') || !Array.isArray(draft.edits) || !Array.isArray(draft.study?.notes)) throw new Error('invalid draft')
    if (draft.edits.some(x => !x || typeof x.text !== 'string') || draft.study.notes.some(x => !x || typeof x.text !== 'string' || typeof x.quote !== 'string' || !Number.isFinite(x.startMs))) throw new Error('invalid content')
    if (typeof draft.study.draft !== 'string' || (draft.study.anchor && (typeof draft.study.anchor.quote !== 'string' || !Number.isFinite(draft.study.anchor.startMs)))) throw new Error('invalid note')
    return { draft, error: '' }
  } catch { return { draft: null, error: '无法恢复本机转录草稿；请重新转录或清除本机草稿。' } }
}

export function saveTranscriptionDraft(storage, completed, edits, study) {
  // Whitelist persisted data: never serialize File objects, blob URLs or paths.
  const raw = JSON.stringify({ version: 1, completed: { id: completed.id, filename: completed.filename }, edits, study })
  if (new Blob([raw]).size > MAX_BYTES) throw new Error('文稿与笔记超过本机草稿容量，请下载保存。')
  try { storage.setItem(TRANSCRIPTION_DRAFT_KEY, raw) } catch { throw new Error('本机保存失败，可能是存储已满或权限受限；请下载文稿和笔记。') }
}
