export const STORY_MAX_SEGMENTS = 64
const MAX_TEXT = 20000
export const STORY_PROJECT_MAX_BYTES = 4 * 1024 * 1024

export function parseStoryProject(source) {
  if (typeof source !== 'string' || new TextEncoder().encode(source).length > STORY_PROJECT_MAX_BYTES) throw new Error('故事项目不能超过 4 MB。')
  let value
  try { value = JSON.parse(source) } catch { throw new Error('无法读取故事项目，请选择从聆界导出的 JSON 文件。') }
  if (value?.format !== 'lingora-story' || value.version !== 1 || !Array.isArray(value.segments) || value.segments.length < 1 || value.segments.length > STORY_MAX_SEGMENTS) throw new Error('故事项目格式不支持，或段落数量超出 1–64 段。')
  return value.segments.map((segment, index) => {
    if (!segment || typeof segment.speaker !== 'string' || segment.speaker.length > 100 || typeof segment.text !== 'string' || segment.text.length > MAX_TEXT || typeof segment.profileId !== 'string' || segment.profileId.length > 200) throw new Error(`第 ${index + 1} 段格式不正确，无法导入。`)
    return { id: crypto.randomUUID(), speaker: segment.speaker, text: segment.text, profileId: segment.profileId }
  })
}

export function serializeStoryProject(segments) {
  const content = JSON.stringify({ format: 'lingora-story', version: 1, segments: segments.map(({ speaker, text, profileId }) => ({ speaker, text, profileId })) }, null, 2)
  parseStoryProject(content)
  return content
}
