/** Bind gallery voices to Nuwa VOICE slices and memory scopes. */

export const VOICE_PERSONA_TRAINING = Object.freeze({
  峰哥: {
    personaId: 'fengge',
    styleTags: Object.freeze(['纪实', '松弛', '叙事']),
    blurb: '纪实松弛，把事情讲清楚。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  刘震云: {
    personaId: 'liuzhenyun',
    styleTags: Object.freeze(['冷幽默', '家常', '叙事']),
    blurb: '克制清醒，家常里带一点冷幽默。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  罗永浩: {
    personaId: 'luoyonghao',
    styleTags: Object.freeze(['直接', '产品', '自嘲']),
    blurb: '说话直接，爱讲产品和自嘲。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  雷军: {
    personaId: 'leijun',
    styleTags: Object.freeze(['清晰', '亲和', '务实']),
    blurb: '清晰亲和，把复杂事情讲务实。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  马云: {
    personaId: 'mayun',
    styleTags: Object.freeze(['愿景', '故事', '激情']),
    blurb: '爱讲愿景和故事，语气有激情。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  白岩松: {
    personaId: 'baiyansong',
    styleTags: Object.freeze(['克制', '理性', '评论']),
    blurb: '克制理性，适合评论和时事。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  单田芳: {
    personaId: 'shantianfang',
    styleTags: Object.freeze(['评书', '沉稳', '章法']),
    blurb: '评书腔，沉稳有章法。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  马季: {
    personaId: 'maji',
    styleTags: Object.freeze(['温厚', '生活', '相声']),
    blurb: '温厚生活气，带着相声劲。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  刘强东: {
    personaId: 'liuqiangdong',
    styleTags: Object.freeze(['稳重', '坚定', '叙事']),
    blurb: '稳重坚定，适合把事情讲明白。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  马化腾: {
    personaId: 'mahuateng',
    styleTags: Object.freeze(['克制', '平稳', '理性']),
    blurb: '克制平稳，语气理性。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  张一鸣: {
    personaId: 'zhangyiming',
    styleTags: Object.freeze(['简洁', '低沉', '思考']),
    blurb: '简洁低沉，说话像在思考。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  郭德纲: {
    personaId: 'guodegang',
    styleTags: Object.freeze(['机敏', '世故', '相声']),
    blurb: '机敏世故，相声口吻。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  赵本山: {
    personaId: 'zhaobenshan',
    styleTags: Object.freeze(['机智', '乡土', '小品']),
    blurb: '机智乡土，小品劲儿。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
  赵丽蓉: {
    personaId: 'zhaolirong',
    styleTags: Object.freeze(['直爽', '泼辣', '生活']),
    blurb: '直爽泼辣，生活气足。',
    memoryScopes: Object.freeze(['user', 'memory', 'conversation']),
  },
})

const TRAINING_NAMES = Object.freeze(
  Object.keys(VOICE_PERSONA_TRAINING).sort((a, b) => b.length - a.length),
)

export function voiceTrainingFromLabel(label, voiceId = '') {
  const text = String(label || '').trim()
  const voice = String(voiceId || '').trim()
  const name = TRAINING_NAMES.find((item) => (
    text === item
    || text.startsWith(`${item}·`)
    || (item === '峰哥' && (text.startsWith('峰哥') || /fengge/i.test(text) || /fengge/i.test(voice)))
  ))
  return name ? VOICE_PERSONA_TRAINING[name] : null
}

function hasItems(value) {
  return Array.isArray(value) && value.some((item) => String(item || '').trim())
}

export function enrichVoiceProfileTraining(profile = {}) {
  if (!profile || typeof profile !== 'object') return profile
  const training = voiceTrainingFromLabel(
    profile.label,
    profile.remoteId || profile.remote_voice_id || profile.voiceId,
  )
  if (!training) return profile
  return {
    ...profile,
    personaId: profile.personaId || training.personaId,
    styleTags: hasItems(profile.styleTags) ? profile.styleTags : [...training.styleTags],
    memoryScopes: hasItems(profile.memoryScopes) ? profile.memoryScopes : [...training.memoryScopes],
  }
}
