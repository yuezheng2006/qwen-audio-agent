// Web Audio timestamps, not wall-clock time or received bytes. Summing each
// scheduled span excludes buffering gaps and audio queued for the future.
export class PlaybackPositions {
  constructor() { this.responses = new Map() }

  schedule(id, start, duration) {
    if (!id) return
    const spans = this.responses.get(id) || []
    spans.push({ start, duration })
    this.responses.set(id, spans)
  }

  playedMs(id, currentTime) {
    const spans = this.responses.get(id)
    if (!spans || !Number.isFinite(currentTime)) return undefined
    return spans.reduce((total, span) => (
      total + Math.max(0, Math.min(span.duration, currentTime - span.start)) * 1000
    ), 0)
  }

  delete(id) { this.responses.delete(id) }
  clear() { this.responses.clear() }
}
