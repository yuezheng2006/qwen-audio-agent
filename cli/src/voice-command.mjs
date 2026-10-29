import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

export async function runVoiceCommand(options, {
  stdout = process.stdout,
  stderr = process.stderr,
  fetchImpl = fetch,
} = {}) {
  stderr.write(`正在使用 ${options.voiceModel} 生成语音…\n`)
  const response = await fetchImpl(
    `${options.url}/api/models/${encodeURIComponent(options.voiceModel)}/generate`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(options.accessToken ? { authorization: `Bearer ${options.accessToken}` } : {}),
      },
      body: JSON.stringify({
        text: options.text,
        ...(options.speaker ? { speaker: options.speaker } : {}),
        ...(options.referenceAudio ? { referenceAudio: resolve(options.referenceAudio) } : {}),
        ...(options.referenceText ? { referenceText: options.referenceText } : {}),
        ...(options.instruction ? { instruction: options.instruction } : {}),
        ...(options.language ? { language: options.language } : {}),
      }),
    },
  )
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error || `本地语音生成失败（${response.status}）`)
  }
  const output = resolve(options.output)
  const audio = Buffer.from(await response.arrayBuffer())
  await writeFile(output, audio, { mode: 0o600 })
  stdout.write(`${JSON.stringify({ status: 'ok', modelId: options.voiceModel, output, bytes: audio.length }, null, options.json ? 2 : 0)}\n`)
  return 0
}

