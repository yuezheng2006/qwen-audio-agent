const MODEL = 'doubao-seed-audio-1-5-261128'
const API_URL = 'https://ark.cn-beijing.volces.com/api/v3/contents/generations'

function clean(value) { return String(value ?? '').trim() }

function audioUrls(payload) {
  const content = payload?.content
  const items = Array.isArray(content) ? content : [content]
  const found = []
  for (const item of items) {
    const audios = item?.audios ?? item?.audio
    for (const audio of Array.isArray(audios) ? audios : audios ? [audios] : []) {
      const url = clean(audio?.url || audio?.audio_url?.url)
      if (url) found.push({ url, type: clean(audio?.type) || 'audio', description: clean(audio?.description) })
    }
    const direct = clean(item?.audio_url?.url || item?.audioUrl || item?.url)
    if (direct) found.push({ url: direct, type: clean(item?.type) || 'audio', description: clean(item?.description) })
  }
  return found
}

function assertDownloadUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new Error('Seed Audio 返回了无效的音频地址') }
  if (url.protocol !== 'https:' || !/(^|\.)volces\.com$|(^|\.)volcengine\.com$/i.test(url.hostname)) {
    throw new Error('Seed Audio 返回了不受信任的下载地址')
  }
  return url.toString()
}

function validateAudio(bytes, format) {
  const kind = clean(format).toLowerCase()
  const valid = kind === 'wav'
    ? bytes.length >= 44 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE'
    : kind === 'ogg_opus'
      ? bytes.length >= 4 && bytes.toString('ascii', 0, 4) === 'OggS'
      : kind === 'mp3'
        ? bytes.length >= 3 && (bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0))
        : bytes.length > 0
  if (!valid) throw new Error(`Seed Audio 返回的 ${kind || '音频'} 文件格式无效`)
}

async function readError(response) {
  let payload = {}
  try { payload = await response.json() } catch { /* use status only */ }
  const error = payload?.error || payload
  const code = clean(error?.code)
  const message = [code, clean(error?.message || payload?.message)].filter((part, index, parts) => part && parts.indexOf(part) === index).join(': ')
  const failure = new Error(message ? `Seed Audio 请求失败：${message}` : `Seed Audio 请求失败（${response.status}）`)
  failure.status = response.status
  failure.code = code
  throw failure
}

export function createSeedAudioProvider({
  apiKey = process.env.ARK_API_KEY,
  endpoint = API_URL,
  model = MODEL,
  fetchImpl = globalThis.fetch,
  maxResponseBytes = 128 * 1024 * 1024,
} = {}) {
  return {
    model,
    configured: Boolean(clean(apiKey)),
    async generate({ prompt, outputFormat = 'wav', audioConfig = {}, include = [], watermark = true, signal } = {}) {
      const text = clean(prompt)
      if (!text) throw new TypeError('请填写 Seed Audio 提示词')
      if (text.length > 20_000) throw new TypeError('Seed Audio 提示词不能超过 20000 个字符')
      if (!clean(apiKey)) throw Object.assign(new Error('未配置火山方舟 API Key，请在系统设置中配置 ARK_API_KEY'), { code: 'ark_api_key_missing' })
      if (typeof fetchImpl !== 'function') throw new TypeError('fetch is required')
      const request = {
        model,
        content: [{ type: 'text', text }],
        output_format: outputFormat,
        audio_config: audioConfig,
        watermark: Boolean(watermark),
        ...(include.length ? { include } : {}),
      }
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(request),
        signal,
      })
      if (!response.ok) await readError(response)
      const payload = await response.json()
      const sources = audioUrls(payload)
      if (!sources.length) throw Object.assign(new Error('Seed Audio 请求成功，但响应中没有找到音频地址'), { code: 'seed_audio_output_missing' })
      const outputs = []
      for (const source of sources) {
        signal?.throwIfAborted()
        const url = assertDownloadUrl(source.url)
        const audioResponse = await fetchImpl(url, { signal })
        if (!audioResponse.ok) throw new Error(`下载 Seed Audio 结果失败（${audioResponse.status}）`)
        const bytes = Buffer.from(await audioResponse.arrayBuffer())
        if (!bytes.length) throw new Error('Seed Audio 返回了空音频')
        if (bytes.length > maxResponseBytes) throw new Error('Seed Audio 音频结果超过本地保存上限')
        validateAudio(bytes, outputFormat)
        outputs.push({ ...source, bytes })
      }
      return {
        id: clean(payload.id),
        model: clean(payload.model, model),
        outputFormat: clean(payload.output_format, outputFormat),
        audioConfig: payload.audio_config || audioConfig,
        usage: payload.usage || null,
        outputs,
        subtitles: payload.content?.subtitles || null,
        raw: payload,
      }
    },
  }
}

export { MODEL as SEED_AUDIO_MODEL, API_URL as SEED_AUDIO_API_URL, audioUrls as extractSeedAudioUrls }
