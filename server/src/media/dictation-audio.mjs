// FFmpeg-normalized 16 kHz mono PCM16 only. Rebuild the WAV rather than assuming
// a 44-byte header: FFmpeg may include LIST metadata or padded chunks.
export function appendDictationSilence(wav, milliseconds = 250) {
  if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') return null
  let format, pcm
  for (let offset = 12; offset + 8 <= wav.length;) {
    const size = wav.readUInt32LE(offset + 4), start = offset + 8
    if (start + size > wav.length) return null
    const kind = wav.toString('ascii', offset, offset + 4)
    if (kind === 'fmt ') format = wav.subarray(start, start + size)
    if (kind === 'data') pcm = wav.subarray(start, start + size)
    offset = start + size + size % 2
  }
  if (!format || format.length < 16 || format.readUInt16LE(0) !== 1 || format.readUInt16LE(2) !== 1 || format.readUInt32LE(4) !== 16000 || format.readUInt16LE(14) !== 16 || !pcm?.length || pcm.length % 2 || !pcm.some(byte => byte !== 0)) return null
  const output = Buffer.alloc(44 + pcm.length + Math.round(16000 * milliseconds / 1000) * 2)
  output.write('RIFF'); output.writeUInt32LE(output.length - 8, 4); output.write('WAVEfmt ', 8)
  output.writeUInt32LE(16, 16); format.copy(output, 20, 0, 16)
  output.write('data', 36); output.writeUInt32LE(output.length - 44, 40); pcm.copy(output, 44)
  return output
}
