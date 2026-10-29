import { inspectCloneSample } from './clone-sample-quality.js'

// The accepted sample remains usable until a replacement passes local checks.
export async function replaceCloneSample(blob, { decode, isCurrent, commit }) {
  let decoded
  try {
    decoded = await decode(await blob.arrayBuffer())
  } catch {
    if (!isCurrent()) return false
    throw new Error('无法解码这段音频，请重新录音或换成 WAV、MP3 文件。')
  }
  if (!isCurrent()) return false
  const report = inspectCloneSample(decoded)
  if (report.status === 'blocked') throw new Error(report.messages.join(' '))
  commit(blob, report)
  return true
}
