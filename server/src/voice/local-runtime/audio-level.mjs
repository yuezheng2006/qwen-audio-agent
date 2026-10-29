// A constant gain for PCM16 WAV, preserving timing, pitch and within-clip dynamics.
// This is sample-peak/RMS control, not LUFS normalization, denoising or a VAD.
export function levelPcm16Wav(input, { targetDb = -20, maxGainDb = 18, peakDb = -1, floorDb = -50, onlyBelowDb } = {}) {
  const audio = Buffer.isBuffer(input) ? input : Buffer.from(input)
  const skip = reason => ({ audio, level: { applied: false, reason } })
  if (audio.length < 44 || audio.toString('ascii', 0, 4) !== 'RIFF' || audio.toString('ascii', 8, 12) !== 'WAVE') return skip('unsupported_format')
  let format, data
  for (let offset = 12; offset + 8 <= audio.length;) {
    const id = audio.toString('ascii', offset, offset + 4), size = audio.readUInt32LE(offset + 4), start = offset + 8
    if (start + size > audio.length) return skip('invalid_chunks')
    if (id === 'fmt ' && size >= 16) format = { codec: audio.readUInt16LE(start), bits: audio.readUInt16LE(start + 14), channels: audio.readUInt16LE(start + 2) }
    if (id === 'data') { if (data) return skip('multiple_data_chunks'); data = { start, size } }
    offset = start + size + size % 2
  }
  if (format?.codec !== 1 || format.bits !== 16 || !format.channels || !data?.size || data.size % (2 * format.channels)) return skip('unsupported_pcm')
  let energy = 0, peak = 0
  for (let i = data.start; i < data.start + data.size; i += 2) {
    const sample = audio.readInt16LE(i) / 32768
    energy += sample * sample; peak = Math.max(peak, Math.abs(sample))
  }
  const rms = Math.sqrt(energy / (data.size / 2)), rmsDb = 20 * Math.log10(rms)
  if (!Number.isFinite(rmsDb) || rmsDb < floorDb) return skip('below_signal_floor')
  if (onlyBelowDb !== undefined && rmsDb >= onlyBelowDb) return { audio, level: { applied: false, reason: 'within_reference_range', inputRmsDb: rmsDb } }
  const desired = targetDb - rmsDb
  const gainDb = Math.min(desired, maxGainDb, peakDb - 20 * Math.log10(peak))
  const gain = 10 ** (gainDb / 20)
  const output = Buffer.from(audio)
  for (let i = data.start; i < data.start + data.size; i += 2) output.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(audio.readInt16LE(i) * gain))), i)
  return { audio: output, level: { applied: true, gainDb, inputRmsDb: rmsDb, outputRmsDb: rmsDb + gainDb, peakLimited: gainDb < Math.min(desired, maxGainDb), gainLimited: desired > maxGainDb, targetDb, peakDb } }
}
