/** Local style-card portraits. Wikimedia faces stay CC-licensed; missing
 *  Commons photos use published web photographs. Never bundled as clone audio. */
export const VOICE_PORTRAIT_FOCUS = Object.freeze({
  张一鸣: '50% 16%',
  赵丽蓉: '50% 40%',
})

export const VOICE_PORTRAITS = Object.freeze({
  雷军: '/avatars/lei-jun.jpg',
  刘强东: '/avatars/liu-qiangdong.jpg',
  马化腾: '/avatars/ma-huateng.jpg',
  张一鸣: '/avatars/zhang-yiming.jpg',
  刘震云: '/avatars/liu-zhenyun.jpg',
  罗永浩: '/avatars/luo-yonghao.jpg',
  马云: '/avatars/ma-yun.jpg',
  白岩松: '/avatars/bai-yansong.jpg',
  单田芳: '/avatars/shan-tianfang.jpg',
  马季: '/avatars/ma-ji.jpg',
  郭德纲: '/avatars/guo-degang.jpg',
  赵本山: '/avatars/zhao-benshan.jpg',
  赵丽蓉: '/avatars/zhao-lirong.jpg',
  峰哥: '/avatars/fengge.jpg',
  沉稳播音男声: '/avatars/broadcast-male.jpg',
  经典配音男声: '/avatars/dub-narrator.jpg',
})

function portraitKey(name) {
  const text = String(name || '').trim()
  if (!text) return ''
  if (VOICE_PORTRAITS[text]) return text
  if (text.startsWith('峰哥') || /fengge/i.test(text)) return '峰哥'
  return Object.keys(VOICE_PORTRAITS).find(key => text.startsWith(`${key}·`)) || ''
}

export function voicePortraitUrl(name) {
  const key = portraitKey(name)
  return key ? VOICE_PORTRAITS[key] : ''
}

export function voicePortraitFocus(name) {
  const key = portraitKey(name)
  return key && VOICE_PORTRAIT_FOCUS[key] ? VOICE_PORTRAIT_FOCUS[key] : ''
}
