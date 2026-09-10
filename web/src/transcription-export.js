export function transcriptText(transcript) {
  return (transcript?.segments || []).map(segment => String(segment.text || '').trim()).filter(Boolean).join('\n')
}

function srtTime(milliseconds) {
  const total = Math.round(milliseconds)
  const hours = Math.floor(total / 3600000)
  const minutes = Math.floor(total / 60000) % 60
  const seconds = Math.floor(total / 1000) % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(total % 1000).padStart(3, '0')}`
}

export function transcriptSrt(transcript) {
  const segments = (transcript?.segments || []).filter(segment => String(segment.text || '').trim())
  if (!segments.length || segments.some(segment => !Number.isFinite(segment.startMs) || !Number.isFinite(segment.endMs) || segment.startMs < 0 || segment.endMs <= segment.startMs)) return ''
  return segments.map((segment, index) => `${index + 1}\n${srtTime(segment.startMs)} --> ${srtTime(segment.endMs)}\n${String(segment.text).trim()}`).join('\n\n') + '\n'
}

export function transcriptVtt(transcript) {
  const srt = transcriptSrt(transcript)
  return srt ? 'WEBVTT\n\n' + srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2') : ''
}

export function validateSubtitleEdits(segments) {
  if (!Array.isArray(segments) || !segments.length) return '没有可编辑的字幕。'
  for (let i = 0; i < segments.length; i++) {
    const item = segments[i]
    if (!String(item.text || '').trim()) return `第 ${i + 1} 条字幕文字不能为空。`
    if (!Number.isFinite(item.startMs) || !Number.isFinite(item.endMs) || item.startMs < 0 || item.endMs <= item.startMs) return `第 ${i + 1} 条字幕时间无效，结束时间必须大于开始时间。`
    if (i > 0 && item.startMs < segments[i - 1].startMs) return `第 ${i + 1} 条字幕开始时间早于上一条。`
  }
  return ''
}

// Split only at supplied word boundaries. Sentence-only timing is never divided
// proportionally: that would manufacture timestamps the recognizer did not emit.
export function layoutSubtitles(segments, { maxChars = 20, maxLines = 2, maxSeconds = 6 } = {}) {
  if (!Number.isInteger(maxChars) || maxChars < 4 || maxChars > 80 || !Number.isInteger(maxLines) || maxLines < 1 || maxLines > 4 || !Number.isFinite(maxSeconds) || maxSeconds <= 0) throw new Error('排版参数无效。')
  const warnings = []
  const wrap = text => {
    const chars = Array.from(String(text).replace(/\s*\n\s*/g, ' ').trim())
    const lines = []
    for (let index = 0; index < chars.length; index += maxChars) lines.push(chars.slice(index, index + maxChars).join(''))
    return lines.join('\n')
  }
  const compact = text => String(text).replace(/\s/g, '')
  const result = segments.flatMap((segment, index) => {
    const words = segment.words?.map(word => ({ ...word, text: word.word ?? word.text, startMs: word.startMs ?? word.start * 1000, endMs: word.endMs ?? word.end * 1000 }))
    const usable = words?.length && words.every((word, position) => typeof word.text === 'string' && Number.isFinite(word.startMs) && Number.isFinite(word.endMs) && word.startMs >= segment.startMs && word.endMs <= segment.endMs && word.endMs > word.startMs && (!position || word.startMs >= words[position - 1].endMs)) && compact(words.map(word => word.text).join('')) === compact(segment.text)
    if (!usable) {
      const text = wrap(segment.text)
      if (text.split('\n').length > maxLines || segment.endMs - segment.startMs > maxSeconds * 1000) warnings.push(`第 ${index + 1} 条缺少可用词级时间，保留整句时间；请手动拆分或校对。`)
      return [{ ...segment, text }]
    }
    let cursor = 0
    const original = String(segment.text)
    for (const word of words) {
      const token = word.text.trim()
      const start = original.indexOf(token, cursor)
      if (start >= cursor) { const end = start + token.length; word.text = original.slice(cursor, end); cursor = end }
    }
    const groups = []
    for (const word of words) {
      let group = groups.at(-1)
      if (!group || Array.from(group.map(item => item.text).join('') + word.text).length > maxChars * maxLines || word.endMs - group[0].startMs > maxSeconds * 1000) { group = []; groups.push(group) }
      group.push(word)
    }
    if (groups.some(group => wrap(group.map(word => word.text).join('')).split('\n').length > maxLines || group.at(-1).endMs - group[0].startMs > maxSeconds * 1000)) warnings.push(`第 ${index + 1} 条包含超长词级片段，保留真实时间与完整文字，请手动校对。`)
    return groups.map((group, part) => ({ ...segment, id: `${segment.id || index}_layout_${part}`, startMs: Math.round(group[0].startMs), endMs: Math.round(group.at(-1).endMs), text: wrap(group.map(word => word.text).join('')), words: group.map(({ startMs: _start, endMs: _end, text: _text, ...word }) => word) }))
  })
  return { segments: result, warnings }
}
