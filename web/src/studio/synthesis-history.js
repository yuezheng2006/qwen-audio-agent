export const SYNTHESIS_HISTORY_DB = 'lingora-studio'
export const SYNTHESIS_HISTORY_STORE = 'synthesis-history'
export const SYNTHESIS_HISTORY_MAX = 20
export const SYNTHESIS_HISTORY_DB_VERSION = 2
export const STUDIO_NARROW_MAX = 700
export const STUDIO_WIDE_MIN = 1101
export const STUDIO_OVERLAY_HISTORY_QUERY = `(max-width: ${STUDIO_WIDE_MIN - 1}px)`

export function isWideStudioHistory(width = globalThis.innerWidth) {
  return Number(width) >= STUDIO_WIDE_MIN
}

export function isOverlayStudioHistory(width = globalThis.innerWidth) {
  return Number(width) < STUDIO_WIDE_MIN
}

export function shouldRevealStudioHistory(width = globalThis.innerWidth) {
  return Number(width) >= STUDIO_WIDE_MIN
}

export function formatHistoryTime(value) {
  if (!value) return ''
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return String(value)
  return new Date(parsed).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

export function isPlayableAudioUrl(url) {
  const value = String(url || '')
  return value.startsWith('data:audio/') || value.startsWith('data:audio') || value.startsWith('blob:')
}

export function blobFromBase64(base64, mime = 'audio/wav') {
  const source = String(base64 || '').trim()
  if (!source) return null
  try {
    const binary = atob(source)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return new Blob([bytes], { type: mime || 'audio/wav' })
  } catch {
    return null
  }
}

export function blobFromDataUrl(url) {
  const value = String(url || '')
  if (!value.startsWith('data:')) return null
  const comma = value.indexOf(',')
  if (comma < 0) return null
  const header = value.slice(5, comma)
  const mime = header.split(';')[0] || 'audio/wav'
  return blobFromBase64(value.slice(comma + 1), mime)
}

export function normalizeStorySegments(value) {
  if (!Array.isArray(value)) return undefined
  const segments = value.map(item => {
    if (!item || typeof item !== 'object') return null
    const speaker = String(item.speaker || '').trim()
    const text = String(item.text || '').trim()
    if (!speaker || !text) return null
    return {
      id: String(item.id || '').trim(),
      speaker,
      text,
      profileId: String(item.profileId || item.profile_id || '').trim(),
    }
  }).filter(Boolean)
  return segments.length ? segments : undefined
}

export function historyKind(item) {
  return item?.kind === 'story' ? 'story' : 'speak'
}

export function historyKindLabel(item) {
  return historyKind(item) === 'story' ? '播客' : '单人'
}

export function filterHistoryByKind(items, kind) {
  const rows = Array.isArray(items) ? items : []
  if (!kind) return rows
  return rows.filter(item => historyKind(item) === kind)
}

export function normalizeHistoryRecord(item) {
  if (!item || typeof item !== 'object') return null
  const id = String(item.id || '').trim()
  const text = String(item.text || '').trim()
  const url = String(item.url || '').trim()
  const audio = item.audio instanceof Blob && item.audio.size > 0 ? item.audio : null
  if (!id || !text) return null
  if (!audio && !isPlayableAudioUrl(url)) return null
  const kind = historyKind(item)
  const segments = kind === 'story' ? normalizeStorySegments(item.segments) : undefined
  return {
    id,
    text,
    voice: String(item.voice || ''),
    url: url || (audio ? '' : ''),
    createdAt: String(item.createdAt || new Date().toISOString()),
    saved: Boolean(item.saved),
    kind,
    profileId: String(item.profileId || '').trim(),
    ...(segments ? { segments } : {}),
    ...(audio ? { audio } : {}),
  }
}

export function createHistoryRecord({
  id,
  kind = 'speak',
  text,
  voice,
  blob,
  url,
  profileId,
  segments,
  saved = false,
}) {
  const audio = blob instanceof Blob && blob.size > 0 ? blob : null
  return normalizeHistoryRecord({
    id: String(id || '').trim() || `${Date.now()}-${Math.random()}`,
    kind,
    text,
    voice,
    url: url || (audio ? URL.createObjectURL(audio) : ''),
    createdAt: new Date().toISOString(),
    saved,
    profileId,
    segments,
    audio,
  })
}

export function speakSourceFromHistory(item) {
  const story = historyKind(item) === 'story' && Array.isArray(item?.segments) && item.segments.length
  return {
    text: story
      ? item.segments.map(segment => String(segment.text || '')).filter(Boolean).join('\n')
      : String(item?.text || ''),
    profileId: String(
      story
        ? (item.segments[0]?.profileId || item.profileId || '')
        : (item?.profileId || ''),
    ).trim(),
    voice: String(item?.voice || ''),
  }
}

export function storySegmentsFromHistory(item) {
  const segments = normalizeStorySegments(item?.segments)
  if (segments) {
    return segments.map((segment, index) => ({
      ...segment,
      id: segment.id || `restored-${index + 1}`,
    }))
  }
  return [{
    id: String(item?.id || 'restored'),
    speaker: String(item?.voice || '旁白').trim() || '旁白',
    text: String(item?.text || ''),
    profileId: String(item?.profileId || '').trim(),
  }]
}

export function dropHistoryRecord(items, id) {
  const target = String(id || '')
  const next = []
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.id === target) {
      if (String(item.url || '').startsWith('blob:')) URL.revokeObjectURL(item.url)
      continue
    }
    next.push(item)
  }
  return next
}

export function capHistoryRecords(items, max = SYNTHESIS_HISTORY_MAX) {
  return (Array.isArray(items) ? items : []).map(normalizeHistoryRecord).filter(Boolean).slice(0, max)
}

export function mergeHistoryRecords(current, stored, max = SYNTHESIS_HISTORY_MAX) {
  const ids = new Set()
  const merged = []
  for (const item of [...capHistoryRecords(current, max), ...capHistoryRecords(stored, max)]) {
    if (ids.has(item.id)) continue
    ids.add(item.id)
    merged.push(item)
  }
  return merged.slice(0, max)
}

function storedRecordFromLegacyItem(item) {
  const normalized = normalizeHistoryRecord(item)
  if (!normalized) return null
  const audio = item.audio instanceof Blob && item.audio.size > 0
    ? item.audio
    : blobFromDataUrl(normalized.url)
  if (!audio) return null
  return persistableHistoryRow(normalized, audio)
}

function persistableHistoryRow(item, audio) {
  return {
    id: item.id,
    text: item.text,
    voice: item.voice,
    createdAt: item.createdAt,
    saved: item.saved,
    kind: historyKind(item),
    profileId: String(item.profileId || '').trim(),
    ...(item.segments ? { segments: item.segments } : {}),
    mime: audio.type || 'audio/wav',
    audio,
  }
}

export function hydrateStoredRecord(row) {
  if (!row || typeof row !== 'object') return null
  const audio = row.audio instanceof Blob && row.audio.size > 0 ? row.audio : blobFromDataUrl(row.url)
  if (!audio) return null
  return normalizeHistoryRecord({
    id: row.id,
    text: row.text,
    voice: row.voice,
    createdAt: row.createdAt,
    saved: row.saved,
    kind: row.kind,
    profileId: row.profileId,
    segments: row.segments,
    url: URL.createObjectURL(audio),
    audio,
  })
}

async function audioBlobFromRecord(item) {
  if (item?.audio instanceof Blob && item.audio.size > 0) return item.audio
  const url = String(item?.url || '')
  if (url.startsWith('data:')) return blobFromDataUrl(url)
  if (url.startsWith('blob:')) {
    try {
      const response = await fetch(url)
      if (!response.ok) return null
      const audio = await response.blob()
      return audio.size > 0 ? audio : null
    } catch {
      return null
    }
  }
  return null
}

function openDatabase() {
  const indexedDB = globalThis.indexedDB
  if (!indexedDB) return Promise.resolve(null)
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const connect = () => {
      const request = indexedDB.open(SYNTHESIS_HISTORY_DB, SYNTHESIS_HISTORY_DB_VERSION)
      request.onupgradeneeded = event => {
        const db = request.result
        const transaction = request.transaction
        if (!db.objectStoreNames.contains(SYNTHESIS_HISTORY_STORE)) {
          db.createObjectStore(SYNTHESIS_HISTORY_STORE, { keyPath: 'id' })
        }
        if (event.oldVersion < 2 && transaction) {
          const store = transaction.objectStore(SYNTHESIS_HISTORY_STORE)
          const legacy = store.get('records')
          legacy.onsuccess = () => {
            const items = Array.isArray(legacy.result?.items) ? legacy.result.items : []
            if (legacy.result) store.delete('records')
            for (const item of items) {
              const row = storedRecordFromLegacyItem(item)
              if (row) store.put(row)
            }
          }
        }
      }
      request.onsuccess = () => finish(request.result)
      request.onerror = () => finish(null)
      request.onblocked = () => {
        setTimeout(() => {
          if (settled) return
          const retry = indexedDB.open(SYNTHESIS_HISTORY_DB, SYNTHESIS_HISTORY_DB_VERSION)
          retry.onsuccess = () => finish(retry.result)
          retry.onerror = () => finish(null)
          retry.onblocked = () => finish(null)
        }, 80)
      }
    }
    connect()
  })
}

export async function loadSynthesisHistory() {
  const db = await openDatabase()
  if (!db) return { ok: false, items: [] }
  try {
    const rows = await new Promise(resolve => {
      const request = db.transaction(SYNTHESIS_HISTORY_STORE, 'readonly').objectStore(SYNTHESIS_HISTORY_STORE).getAll()
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : [])
      request.onerror = () => resolve(null)
    })
    if (!rows) return { ok: false, items: [] }
    const items = capHistoryRecords(
      rows
        .filter(row => row?.id !== 'records')
        .map(hydrateStoredRecord)
        .filter(Boolean)
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || String(right.id).localeCompare(String(left.id))),
    )
    return { ok: true, items }
  } finally {
    db.close()
  }
}

export async function saveSynthesisHistory(items) {
  const records = capHistoryRecords(items)
  const rows = []
  for (const item of records) {
    const audio = await audioBlobFromRecord(item)
    if (!audio) continue
    rows.push(persistableHistoryRow(item, audio))
  }
  const db = await openDatabase()
  if (!db) return { ok: false, items: records }
  try {
    const ok = await new Promise(resolve => {
      const transaction = db.transaction(SYNTHESIS_HISTORY_STORE, 'readwrite')
      const store = transaction.objectStore(SYNTHESIS_HISTORY_STORE)
      store.clear()
      for (const row of rows) store.put(row)
      transaction.oncomplete = () => resolve(true)
      transaction.onerror = () => resolve(false)
      transaction.onabort = () => resolve(false)
    })
    return { ok, items: records }
  } finally {
    db.close()
  }
}

export function clearSynthesisHistoryDatabase() {
  const indexedDB = globalThis.indexedDB
  if (!indexedDB) return Promise.resolve()
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(SYNTHESIS_HISTORY_DB)
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    request.onblocked = () => resolve()
  })
}
