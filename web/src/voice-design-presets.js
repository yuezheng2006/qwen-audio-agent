/** Short chips that fill the CosyVoice design description. Copy, not a second model. */
export const VOICE_DESIGN_PRESETS = Object.freeze([
  {
    id: 'warm-story',
    label: '温暖旁白',
    name: '温暖故事旁白',
    description: '温暖沉稳的成年女声，语速舒缓，吐字清晰，适合讲述睡前故事。',
  },
  {
    id: 'calm-male',
    label: '沉稳男声',
    name: '沉稳旁白',
    description: '成熟稳重的成年男声，中等语速，气息平稳，适合纪录片与说明。',
  },
  {
    id: 'bright-host',
    label: '轻快主持',
    name: '轻快女声',
    description: '明亮亲和的青年女声，语速轻快，带一点笑意，适合问候与分享。',
  },
  {
    id: 'news',
    label: '新闻播报',
    name: '新闻播报',
    description: '清晰端正的中年男声，吐字干净，节奏稳健，适合新闻与资讯播报。',
  },
  {
    id: 'child',
    label: '童声叙事',
    name: '童声叙事',
    description: '清亮的儿童声音，语速自然，带着好奇与轻快，适合童话故事。',
  },
  {
    id: 'chat',
    label: '口语闲谈',
    name: '口语闲谈',
    description: '自然口语化的青年男声，略带生活气息，像在和熟人聊天。',
  },
])

export function applyVoiceDesignPreset(preset, current = {}) {
  if (!preset) return current
  const label = String(current.label || '').trim()
  return {
    label: label || preset.name,
    description: preset.description,
  }
}
