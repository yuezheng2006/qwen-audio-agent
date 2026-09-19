export const PODCAST_MODES = ['quick', 'deep', 'debate']
export const PODCAST_SCRIPT_MAX_SEGMENTS = 64

const MODE_GUIDE = {
  quick: '8 到 12 轮对白，每轮 1 到 3 句。轻松开场、把话题讲清楚、自然收束。适合大约两三分钟。',
  deep: '14 到 22 轮对白，有层次地展开背景、分歧和结论。每轮仍保持口语短句，不要写成文章。',
  debate: '两位主持各持明确立场，轮流交锋，最后各自用一句收束。必须两人交替，不能一人连说两轮。',
}

function trimText(value) {
  return String(value || '').trim()
}

export function normalizePodcastMode(value) {
  const mode = trimText(value).toLowerCase()
  return PODCAST_MODES.includes(mode) ? mode : 'quick'
}

export function normalizePodcastSpeakers(speakers) {
  if (!Array.isArray(speakers)) return []
  const seen = new Set()
  const hosts = []
  for (const item of speakers) {
    const profileId = trimText(item?.profileId || item?.profile_id)
    if (!profileId || seen.has(profileId)) continue
    seen.add(profileId)
    hosts.push({
      profileId,
      speaker: trimText(item?.speaker || item?.label) || `主持 ${hosts.length + 1}`,
    })
    if (hosts.length === 2) break
  }
  return hosts
}

export function extractJsonObject(text) {
  const trimmed = trimText(text)
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = trimText(fenced?.[1] || trimmed)
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw Object.assign(new Error('播客文稿格式无效，请换个话题重试。'), { code: 'podcast_script_invalid' })
  }
  try {
    return JSON.parse(source.slice(start, end + 1))
  } catch {
    throw Object.assign(new Error('播客文稿格式无效，请换个话题重试。'), { code: 'podcast_script_invalid' })
  }
}

function matchHost(name, hosts) {
  const needle = trimText(name).toLowerCase()
  if (!needle) return null
  return hosts.find(host => host.speaker.toLowerCase() === needle)
    || hosts.find(host => needle.includes(host.speaker.toLowerCase()) || host.speaker.toLowerCase().includes(needle))
    || null
}

export function assignPodcastSpeakers(rawSegments, hosts, { maxSegments = PODCAST_SCRIPT_MAX_SEGMENTS } = {}) {
  if (!Array.isArray(hosts) || !hosts.length) {
    throw Object.assign(new Error('请先选择主持。'), { code: 'podcast_speakers_required' })
  }
  const segments = []
  for (const item of Array.isArray(rawSegments) ? rawSegments : []) {
    const text = trimText(item?.text || item?.content)
    if (!text) continue
    const host = matchHost(item?.speaker || item?.name, hosts) || hosts[segments.length % hosts.length]
    segments.push({
      speaker: host.speaker,
      text,
      profileId: host.profileId,
      profile_id: host.profileId,
    })
    if (segments.length >= maxSegments) break
  }
  if (!segments.length) {
    throw Object.assign(new Error('没有生成可用对白，请换个话题重试。'), { code: 'podcast_script_empty' })
  }
  return segments
}

export function podcastScriptPrompt({ topic, requirements, mode, speakers } = {}) {
  const hosts = normalizePodcastSpeakers(speakers)
  const resolvedMode = normalizePodcastMode(mode)
  const names = hosts.map(item => item.speaker)
  const system = [
    '你是播客编剧。只输出一个 JSON 对象，不要解释，不要 Markdown。',
    'JSON 形状：{"title":"节目标题","segments":[{"speaker":"主持名","text":"台词"}]}。',
    '台词必须是能直接朗读的口语中文，不要舞台指示、括号动作、音效或旁白标记。',
    'speaker 只能使用用户给出的主持名，不要发明新角色。',
  ].join('')
  const user = [
    `话题：${trimText(topic)}`,
    requirements ? `要求：${trimText(requirements)}` : '要求：无额外限制。',
    `模式：${resolvedMode}（${resolvedMode === 'quick' ? '快谈' : resolvedMode === 'deep' ? '深谈' : '辩论'}）。${MODE_GUIDE[resolvedMode]}`,
    `主持：${names.join('、') || '未指定'}。${names.length === 1 ? '单人讲述。' : '两人轮流对话。'}`,
    `segments 至少 6 条、最多 ${PODCAST_SCRIPT_MAX_SEGMENTS} 条。`,
  ].join('\n')
  return { system, user, mode: resolvedMode, speakers: hosts }
}

export async function requestPodcastScriptText({
  baseUrl,
  apiKey,
  model,
  system,
  user,
  timeoutMs = 90_000,
  maxTokens = 2500,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!apiKey || !baseUrl || !model) {
    throw Object.assign(new Error('请先配置通义语音密钥'), { code: 'studio_llm_unconfigured', status: 503 })
  }
  const endpoint = `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const request = async (includeExtras) => fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(includeExtras ? { temperature: 0.7, max_tokens: maxTokens } : {}),
    }),
    signal: controller.signal,
  })
  try {
    let response = await request(true)
    if (response.status === 400) {
      await response.body?.cancel?.()
      response = await request(false)
    }
    if (!response.ok) {
      const detail = String(await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300)
      throw Object.assign(new Error(detail || '写稿失败，请稍后重试。'), { code: 'podcast_script_failed', status: 502 })
    }
    const payload = await response.json()
    return String(payload?.choices?.[0]?.message?.content || '')
  } catch (error) {
    if (error?.code) throw error
    if (error?.name === 'AbortError') {
      throw Object.assign(new Error('写稿超时，请换个更短的话题重试。'), { code: 'podcast_script_timeout', status: 504 })
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function generatePodcastScript({
  topic,
  requirements,
  mode,
  speakers,
  llm = {},
  callText,
} = {}) {
  const prompt = podcastScriptPrompt({ topic, requirements, mode, speakers })
  if (!trimText(topic)) {
    throw Object.assign(new Error('请先填写话题'), { code: 'podcast_topic_required', status: 400 })
  }
  if (prompt.mode === 'debate' && prompt.speakers.length !== 2) {
    throw Object.assign(new Error('辩论模式需要两位主持'), { code: 'podcast_speakers_required', status: 400 })
  }
  if (!prompt.speakers.length) {
    throw Object.assign(new Error('请先选择主持'), { code: 'podcast_speakers_required', status: 400 })
  }
  const content = callText
    ? await callText({ system: prompt.system, user: prompt.user })
    : await requestPodcastScriptText({
      baseUrl: llm.baseUrl,
      apiKey: llm.apiKey,
      model: llm.model,
      system: prompt.system,
      user: prompt.user,
    })
  const parsed = extractJsonObject(content)
  const segments = assignPodcastSpeakers(parsed?.segments, prompt.speakers)
  return {
    title: trimText(parsed?.title) || trimText(topic),
    mode: prompt.mode,
    segments,
  }
}
