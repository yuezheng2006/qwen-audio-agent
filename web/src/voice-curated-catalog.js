// Curated voice references are identity/style cards only. They never bundle
// recordings of real people; an authorized sample is required before cloning.
export const CURATED_VOICE_REFERENCES = Object.freeze([
  { id: 'style-lei-jun', name: '雷军', style: '清晰、亲和、发布会表达', source: '需本人授权样本' },
  { id: 'style-liu-qiangdong', name: '刘强东', style: '稳重、坚定、叙事表达', source: '需本人授权样本' },
  { id: 'style-ma-huateng', name: '马化腾', style: '克制、平稳、理性表达', source: '需本人授权样本' },
  { id: 'style-zhang-yiming', name: '张一鸣', style: '简洁、低沉、思考感', source: '需本人授权样本' },
  { id: 'style-broadcast-male', name: '沉稳播音男声', style: '新闻播报、纪录片、长文朗读', source: '可用授权或自录样本' },
  { id: 'style-dub-narrator', name: '经典配音男声', style: '角色对白、故事、情绪变化', source: '可用公共领域或自录样本' },
])

export function filterCuratedVoiceReferences(query = '') {
  const needle = String(query || '').trim().toLowerCase()
  if (!needle) return [...CURATED_VOICE_REFERENCES]
  return CURATED_VOICE_REFERENCES.filter(item => `${item.name} ${item.style}`.toLowerCase().includes(needle))
}
