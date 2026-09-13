// Local-first visual observation gate. Frames are only accepted after the
// caller explicitly enables observation, and unchanged frames are suppressed.
export function createVisualObservationGate({ minIntervalMs = 1000 } = {}) {
  let enabled = false
  let lastAt = -Infinity
  let lastFingerprint = ''
  return {
    enable() { enabled = true; lastAt = -Infinity; lastFingerprint = '' },
    disable() { enabled = false; lastFingerprint = '' },
    accept(frame, now = Date.now()) {
      if (!enabled || typeof frame !== 'string' || !frame) return false
      if (now - lastAt < minIntervalMs) return false
      // Sampling avoids retaining or hashing the full image in memory.
      const fingerprint = `${frame.length}:${frame.slice(0, 48)}:${frame.slice(-48)}`
      if (fingerprint === lastFingerprint) return false
      lastAt = now
      lastFingerprint = fingerprint
      return true
    },
  }
}
