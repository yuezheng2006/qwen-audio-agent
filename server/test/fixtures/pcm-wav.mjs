function wav(amplitude, channels = 1) {
  const b = Buffer.alloc(44 + 1600 * channels * 2)
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000 * channels, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40)
  for (let i = 0; i < 1600; i++) for (let c = 0; c < channels; c++) b.writeInt16LE(Math.round(amplitude * Math.sin(i * Math.PI / 20) * (c ? 0.5 : 1) * 32767), 44 + (i * channels + c) * 2)
  return b
}

export { wav }
