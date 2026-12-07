const SPEAKER = /^([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 _·-]{0,23})$/u

function speakerOf(value) {
  const name = String(value || '').trim()
  return SPEAKER.test(name) ? name : ''
}

function takeLine(line) {
  const bracket = line.match(/^\[([^\]]{1,24})\]\s*(.*)$/)
  if (bracket) return { speaker: speakerOf(bracket[1]), text: bracket[2].trim() }
  const labeled = line.match(/^([^:：]{1,24})[:：]\s*(.*)$/)
  if (labeled) return { speaker: speakerOf(labeled[1]), text: labeled[2].trim() }
  return null
}

export function parseDialogueScript(source, { maxSegments = 80 } = {}) {
  const segments = []
  let current = null
  for (const raw of String(source || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      current = null
      continue
    }
    const labeled = takeLine(line)
    if (labeled?.speaker) {
      current = { speaker: labeled.speaker, text: labeled.text }
      if (current.text) segments.push(current)
      else current = null
    } else if (current) {
      const last = segments[segments.length - 1]
      last.text = `${last.text} ${line}`.trim()
      current = last
    } else {
      current = { speaker: '旁白', text: line }
      segments.push(current)
    }
    if (segments.length >= maxSegments) break
  }
  return segments.filter(item => item.text)
}
