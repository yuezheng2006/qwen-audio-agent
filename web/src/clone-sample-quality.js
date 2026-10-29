/** Lightweight signal checks, not speaker identity, similarity or perceptual quality. */
export function inspectCloneSample(audio) {
  const rate = Number(audio?.sampleRate)
  const length = Number(audio?.length)
  const channels = Number(audio?.numberOfChannels)
  const blocked = message => ({ status: 'blocked', messages: [message], duration: 0, metrics: null })
  if (!Number.isFinite(rate) || rate < 8000 || !Number.isInteger(length) || length < 1 || !Number.isInteger(channels) || channels < 1 || channels > 8) return blocked('音频数据无效，请重新录音或更换文件。')
  const duration = length / rate
  if (duration > 120) return blocked('样本超过 2 分钟，请先截取一段清晰、连续的人声。')
  let energy = 0, peak = 0, clipped = 0, invalid = false, activeFrames = 0
  const data = Array.from({ length: channels }, (_, index) => audio.getChannelData(index))
  if (data.some(channel => channel.length !== length)) return blocked('音频声道不完整，请更换文件。')
  const frame = Math.max(1, Math.round(rate * 0.02))
  for (let start = 0; start < length; start += frame) {
    const end = Math.min(length, start + frame)
    let frameEnergy = 0
    for (const channel of data) {
      let sum = 0
      for (let index = start; index < end; index++) {
        const value = channel[index]
        if (!Number.isFinite(value)) { invalid = true; continue }
        const absolute = Math.abs(value)
        peak = Math.max(peak, absolute)
        if (absolute >= 0.998) clipped++
        sum += value * value
      }
      energy += sum
      // Analyze each channel before combining, so opposite phases cannot cancel.
      frameEnergy = Math.max(frameEnergy, sum / (end - start))
    }
    if (Math.sqrt(frameEnergy) >= 0.003) activeFrames += end - start
  }
  if (invalid) return blocked('音频含无效采样数据，请更换文件。')
  const rms = Math.sqrt(energy / (length * channels))
  const metrics = { peak, rmsDb: Math.round(20 * Math.log10(Math.max(rms, 1e-8))), clippedRatio: clipped / (length * channels), activeSeconds: activeFrames / rate, silentRatio: 1 - activeFrames / length }
  const messages = []
  if (peak < 0.00001) return { status: 'blocked', duration, metrics, messages: ['录音几乎没有声音，请检查麦克风后重新录制。'] }
  if (metrics.rmsDb < -38) messages.push('音量偏低，建议靠近麦克风重新录制；自动放大也会放大底噪。')
  if (metrics.clippedRatio >= 0.001) messages.push('检测到削波风险，声音可能失真；请降低输入音量重新录制。')
  if (metrics.silentRatio > 0.5) messages.push('低电平或静音片段较多，建议换成连续、清晰的人声样本。')
  return { status: messages.length ? 'warning' : 'checked', duration, metrics, messages: messages.length ? messages : ['未发现明显的静音、低音量或削波问题。'] }
}
