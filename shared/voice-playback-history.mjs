// Only provider-supplied alignment establishes a text/audio boundary. Never
// estimate character offsets from the proportion of audio that was played.
export function playbackHistory({ text = '', playedMs, audioMs = 0, complete = false, boundaries = [] }) {
  const known = Number.isFinite(playedMs) && playedMs >= 0
  const position = known ? Math.min(playedMs, audioMs) : null
  let textEnd = 0
  for (const boundary of boundaries) {
    if (known && boundary && Number.isFinite(boundary.audioEndMs)
      && boundary.audioEndMs > 0 && boundary.audioEndMs <= position
      && Number.isInteger(boundary.textEnd)
      && boundary.textEnd > textEnd && boundary.textEnd <= text.length) {
      textEnd = boundary.textEnd
    }
  }
  if (known && complete && audioMs > 0 && position + 1e-6 >= audioMs) textEnd = text.length
  const heardText = text.slice(0, textEnd)
  const full = textEnd === text.length && text.length > 0
  const note = full ? '' : position === 0
    ? '[语音未播放；不要假设用户已获知该回答中的信息。]'
    : '[语音播放未确认完整；其余已播放文字无法确定，不要假设用户已获知未确认的内容。]'
  return {
    content: [heardText, note].filter(Boolean).join('\n'),
    heardText,
    playedMs: position,
    precision: full ? 'response' : textEnd ? 'provider-boundary' : 'unknown',
  }
}
