/**
 * ListenHub OpenAPI podcast generation.
 * https://listenhub.ai/docs/zh/openapi
 */

import { decodeMp3ToPcm16 } from '../cascade/adapters/listenhub-tts.mjs'
import { pcm16ToWav } from './preview.mjs'

export const LISTENHUB_OPENAPI_BASE = 'https://api.marswave.ai'
export const LISTENHUB_PODCAST_PROVIDER = 'listenhub-podcast'

function trimText(value) {
  return String(value || '').trim()
}

export function listenHubOpenApiUrl(baseUrl, path) {
  const root = trimText(baseUrl) || LISTENHUB_OPENAPI_BASE
  return `${root.replace(/\/+$/, '')}/openapi/v1${path.startsWith('/') ? path : `/${path}`}`
}

export function listenHubPodcastQuery({ topic, requirements } = {}) {
  const title = trimText(topic)
  const extra = trimText(requirements)
  if (!title) return ''
  return extra ? `${title}\n要求：${extra}` : title
}

function failure(message, code = 'listenhub_failed', status = 502) {
  return Object.assign(new Error(message), { code, status })
}

export function unwrapListenHub(payload, label = 'ListenHub') {
  if (!payload || typeof payload !== 'object') {
    throw failure(`${label} 返回无效响应`)
  }
  if (Number(payload.code) !== 0) {
    throw failure(`${label} 失败：${trimText(payload.message) || payload.code}`, 'listenhub_failed', 502)
  }
  return payload.data
}

export function normalizeListenHubScripts(scripts, hosts = []) {
  const rows = Array.isArray(scripts) ? scripts : []
  return rows.map((item, index) => {
    const speakerId = trimText(item?.speakerId || item?.speaker_id)
    const host = hosts.find(entry => entry.voice === speakerId) || hosts[index % Math.max(hosts.length, 1)] || {}
    return {
      speaker: trimText(item?.speakerName || item?.speaker) || host.speaker || `主持 ${index + 1}`,
      text: trimText(item?.content || item?.text),
      profile_id: host.profileId || host.profile_id || null,
      speaker_id: speakerId || host.voice || '',
    }
  }).filter(item => item.text)
}

async function listenHubJson(url, {
  apiKey,
  method = 'GET',
  body,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const key = trimText(apiKey)
  if (!key) throw failure('请先配置 ListenHub 密钥', 'studio_listenhub_unconfigured', 503)
  const response = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = trimText(payload?.message) || `HTTP ${response.status}`
    throw failure(`ListenHub 请求失败：${detail}`)
  }
  return unwrapListenHub(payload)
}

export async function createListenHubEpisode({
  apiKey,
  baseUrl,
  query,
  speakers,
  language = 'zh',
  mode = 'quick',
  speed,
  fetchImpl = globalThis.fetch,
} = {}) {
  const hosts = Array.isArray(speakers) ? speakers.map(item => ({
    speakerId: trimText(item?.speakerId || item?.voice),
  })).filter(item => item.speakerId) : []
  if (!hosts.length) throw failure('请选择 1 到 2 位主持', 'podcast_speakers_required', 400)
  const data = await listenHubJson(listenHubOpenApiUrl(baseUrl, '/podcast/episodes'), {
    apiKey,
    method: 'POST',
    body: {
      query: trimText(query),
      speakers: hosts,
      language: trimText(language) || 'zh',
      mode: trimText(mode) || 'quick',
      ...(Number.isFinite(Number(speed)) ? { speed: Number(speed) } : {}),
    },
    fetchImpl,
  })
  const episodeId = trimText(data?.episodeId)
  if (!episodeId) throw failure('ListenHub 未返回节目 ID')
  return { episodeId, ...data }
}

export async function getListenHubEpisode({
  apiKey,
  baseUrl,
  episodeId,
  fetchImpl = globalThis.fetch,
} = {}) {
  const id = trimText(episodeId)
  if (!id) throw failure('缺少节目 ID', 'podcast_episode_required', 400)
  return listenHubJson(listenHubOpenApiUrl(baseUrl, `/podcast/episodes/${encodeURIComponent(id)}`), {
    apiKey,
    fetchImpl,
  })
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export async function waitForListenHubEpisode({
  apiKey,
  baseUrl,
  episodeId,
  fetchImpl = globalThis.fetch,
  timeoutMs = 300_000,
  initialWaitMs = 5_000,
  intervalMs = 5_000,
} = {}) {
  const started = Date.now()
  if (initialWaitMs > 0) await sleep(initialWaitMs)
  let last
  while (Date.now() - started < timeoutMs) {
    last = await getListenHubEpisode({ apiKey, baseUrl, episodeId, fetchImpl })
    const status = trimText(last?.processStatus).toLowerCase()
    if (status === 'success') return last
    if (status === 'failed') {
      throw failure(`ListenHub 生成失败：${trimText(last?.message) || last?.failCode || 'unknown'}`)
    }
    await sleep(intervalMs)
  }
  throw failure(`ListenHub 生成超时（${timeoutMs}ms）`, 'listenhub_timeout')
}

export async function downloadListenHubWav(audioUrl, {
  fetchImpl = globalThis.fetch,
  decodeMp3 = decodeMp3ToPcm16,
  sampleRate = 24000,
} = {}) {
  const url = trimText(audioUrl)
  if (!url) throw failure('ListenHub 未返回音频地址')
  const response = await fetchImpl(url)
  if (!response.ok) throw failure(`ListenHub 音频下载失败（${response.status}）`)
  const mp3 = Buffer.from(await response.arrayBuffer())
  if (!mp3.length) throw failure('ListenHub 返回空音频')
  const pcm = await decodeMp3(mp3, sampleRate)
  if (!pcm?.length) throw failure('ListenHub 音频解码为空')
  return pcm16ToWav(pcm, sampleRate)
}

export async function generateListenHubPodcast({
  topic,
  requirements,
  speakers = [],
  language = 'zh',
  mode = 'quick',
  apiKey,
  baseUrl,
  sampleRate = 24000,
  fetchImpl = globalThis.fetch,
  decodeMp3 = decodeMp3ToPcm16,
  timeoutMs,
  initialWaitMs,
  intervalMs,
} = {}) {
  const query = listenHubPodcastQuery({ topic, requirements })
  if (!query) throw failure('请先填写话题', 'podcast_topic_required', 400)
  const created = await createListenHubEpisode({
    apiKey,
    baseUrl,
    query,
    speakers,
    language,
    mode,
    fetchImpl,
  })
  const episode = await waitForListenHubEpisode({
    apiKey,
    baseUrl,
    episodeId: created.episodeId,
    fetchImpl,
    timeoutMs,
    initialWaitMs,
    intervalMs,
  })
  const wav = await downloadListenHubWav(episode.audioUrl, { fetchImpl, decodeMp3, sampleRate })
  const segments = normalizeListenHubScripts(episode.scripts, speakers)
  return {
    title: trimText(episode.title) || trimText(topic),
    wav,
    segments,
    report: {
      provider: LISTENHUB_PODCAST_PROVIDER,
      episode_id: created.episodeId,
      credits: episode.credits || 0,
      speaker_count: new Set(segments.map(item => item.speaker)).size || speakers.length,
      segment_count: segments.length,
    },
  }
}
