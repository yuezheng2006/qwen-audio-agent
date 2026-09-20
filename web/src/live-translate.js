import { blobFromBase64 } from './studio/synthesis-history.js'

export function emptyTranslateLog() {
  return { sourceDraft: '', turns: [], pipeline: 'mic', side: 'source' }
}

export function translationLines(log) {
  return (log?.turns || [])
    .map(turn => ({ id: turn.id, text: String(turn.translation || '').trim() }))
    .filter(item => item.text)
}

export function translationScript(log) {
  return translationLines(log).map(item => item.text).join('\n')
}

export async function speakTranslation({
  text,
  fetchImpl = globalThis.fetch,
  url,
}) {
  const body = String(text || '').trim()
  if (!body) throw new Error('没有可朗读的译文')
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: body }),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `朗读失败（${response.status}）`)
  const blob = blobFromBase64(payload.audio_base64)
  if (!blob) throw new Error('朗读没有返回音频')
  return blob
}

export function reduceTranslateLog(log, event) {
  const current = log || emptyTranslateLog()
  if (!event?.type) return current
  if (event.type === 'pipeline') return { ...current, pipeline: event.stage || current.pipeline }
  if (event.type === 'source.partial') {
    const side = event.side || current.side
    const committed = current.turns
      .filter(item => (item.side || 'source') === side)
      .map(item => item.source)
      .join('')
    let draft = String(event.text || '')
    if (committed && draft.startsWith(committed)) draft = draft.slice(committed.length)
    return { ...current, sourceDraft: draft, side }
  }
  if (event.type === 'source.committed') {
    const existing = current.turns.find(item => item.id === event.id)
    const turns = current.turns.filter(item => item.id !== event.id)
    return {
      ...current,
      sourceDraft: '',
      turns: [...turns, {
        id: event.id,
        source: String(event.text || ''),
        translation: existing?.translation || '',
        side: event.side || existing?.side || current.side,
        speaker: event.speaker || existing?.speaker || '',
      }],
    }
  }
  if (event.type === 'translation.partial' || event.type === 'translation.committed') {
    return {
      ...current,
      turns: current.turns.map(turn => (
        turn.id === event.sourceId
          ? {
              ...turn,
              translation: String(event.text || ''),
              speaker: event.speaker || turn.speaker || '',
            }
          : turn
      )),
    }
  }
  return current
}

export function pacingCaption(knobs, template, extras = {}) {
  if (!knobs) return ''
  return String(template || '')
    .replace('{chunking}', extras.chunking || knobs.chunking)
    .replace('{words}', String(knobs.chunkWords))
    .replace('{delay}', String(knobs.maxDelayMs))
    .replace('{speed}', String(knobs.speed))
}

export function schedulePlaybackCursor(now, cursor, duration, gap = 0) {
  const start = Math.max(Number(now) || 0, Number(cursor) || 0)
  return start + Math.max(0, Number(duration) || 0) + Math.max(0, Number(gap) || 0)
}

export function shouldPauseMic(now, playbackUntil) {
  return Number(now) < Number(playbackUntil)
}
