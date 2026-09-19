export async function readingAudioFilename(blob, title) {
  const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer())
  const tag = (start, length) => String.fromCharCode(...bytes.slice(start, start + length))
  const extension = tag(0, 4) === 'RIFF' && tag(8, 4) === 'WAVE' ? 'wav'
    : tag(0, 4) === 'OggS' ? 'ogg'
      : tag(0, 4) === 'fLaC' ? 'flac'
        : tag(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) === 0x02) ? 'mp3'
          : tag(4, 4) === 'ftyp' && blob.type.startsWith('audio/') ? 'm4a' : ''
  if (!extension) throw new Error('章节音频格式无法识别，请检查朗读服务返回的文件。')
  const safeTitle = String(title || '章节音频').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 100) || '章节音频'
  return `${safeTitle}.${extension}`
}

export function triggerBlobDownload(blob, filename) {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
