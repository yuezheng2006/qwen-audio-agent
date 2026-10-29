import { readBoundedResponse } from './providers.mjs'

export async function writeSongDraft(config, input, { fetchImpl = fetch, signal } = {}) {
  const brief = String(input.brief || '').trim()
  if (!brief || brief.length > 2000) throw new Error('请输入 1–2000 字创作想法。')
  if (!config.writerKey) throw new Error('请先配置百炼 API Key，才能使用一句话写歌。')
  const response = await fetchImpl('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', {
    method: 'POST', headers: { authorization: `Bearer ${config.writerKey}`, 'content-type': 'application/json' }, signal: signal || AbortSignal.timeout(60000),
    body: JSON.stringify({ model: 'qwen-plus', response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: '你是原创歌曲创作助手。返回 JSON 对象，只有 title、style、lyrics 三个字符串。title 最多 80 字；style 最多 512 字，描述音乐风格、乐器、节奏与唱法；lyrics 最多 3000 字，使用 [Verse]、[Chorus]、[Bridge] 标记段落。创作原创歌词，不引用现有歌曲。纯音乐任务 lyrics 返回空字符串。' },
      { role: 'user', content: `${input.instrumental ? '创作纯音乐方案。' : '创作带人声的歌曲。'}\n${brief}` },
    ] }),
  })
  if (!response.ok) throw new Error(`写歌服务暂不可用（${response.status}），请检查密钥或稍后重试。`)
  const payload = JSON.parse((await readBoundedResponse(response, 128 * 1024)).toString('utf8'))
  let result
  try { result = JSON.parse(payload.choices?.[0]?.message?.content || '') } catch { throw new Error('写歌服务未返回有效草稿，请重试。') }
  for (const [key, max] of [['title', 80], ['style', 512], ['lyrics', 3000]]) if (typeof result[key] !== 'string' || result[key].length > max) throw new Error('写歌草稿格式或长度无效，请重试。')
  if (!result.title.trim() || !result.style.trim() || (!input.instrumental && !result.lyrics.trim())) throw new Error('写歌草稿内容不完整，请重试。')
  return { title: result.title, style: result.style, lyrics: input.instrumental ? '' : result.lyrics }
}
