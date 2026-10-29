import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CURATED_CELEB_NAMES,
  DEMOTED_CELEB_NAMES,
  designModelChipLabel,
  designServiceCaption,
  friendlyVoiceName,
  isDraftCelebVoice,
  isStudioReadyProfile,
  organizeVoiceProfiles,
  previewDownloadFilename,
  previewDownloadHref,
  previewUrlFor,
  shortTechnicalId,
  voiceServiceLabel,
} from '../src/voice-gallery.js'

test('transport IDs stay in tooltips, not as hero strings', () => {
  assert.equal(shortTechnicalId(''), '')
  assert.equal(shortTechnicalId('short-id'), 'short-id')
  assert.equal(
    shortTechnicalId('qwen-audio-3.0-tts-flash-shantfdn-e3bfc3cb06504c1986b473fa4c368c00'),
    'qwen-audio…368c00',
  )
})

test('friendly names drop source and denoise suffixes', () => {
  assert.equal(friendlyVoiceName({ label: '郭德纲·划船·降噪' }), '郭德纲')
  assert.equal(friendlyVoiceName({ label: '罗永浩·大连·降噪' }), '罗永浩')
  assert.equal(friendlyVoiceName({ label: '刘震云·北大·降噪' }), '刘震云')
  assert.equal(friendlyVoiceName({ label: '雷军·年度演讲·降噪' }), '雷军')
  assert.equal(friendlyVoiceName({ label: '周迅·访谈·降噪' }), '周迅')
  assert.equal(friendlyVoiceName({ label: '峰哥复刻' }), '峰哥复刻')
})

test('active roster after QA removals', () => {
  for (const name of ['刘震云', '罗永浩', '雷军', '马云', '白岩松', '单田芳', '马季', '刘强东', '马化腾', '张一鸣', '郭德纲', '赵本山', '赵丽蓉']) {
    assert.ok(CURATED_CELEB_NAMES.includes(name), name)
    assert.equal(isDraftCelebVoice({ label: `${name}·样本·降噪` }), false)
  }
})

test('QA rejects are demoted and hidden', () => {
  for (const name of ['周迅', '黄渤', '徐峥', '林志玲', '冯巩']) {
    assert.ok(DEMOTED_CELEB_NAMES.includes(name), name)
    assert.equal(isDraftCelebVoice({ label: `${name}·任意·降噪` }), true)
  }
})

test('friendly names still resolve for kept classics', () => {
  assert.equal(friendlyVoiceName({ label: '单田芳·白眉大侠·降噪' }), '单田芳')
  assert.equal(friendlyVoiceName({ label: '马季·多层饭店·降噪' }), '马季')
})

test('non-denoise celeb samples are drafts', () => {
  assert.equal(isDraftCelebVoice({ label: '郭德纲·划船刺使' }), true)
  assert.equal(isDraftCelebVoice({ label: '罗永浩·单人2' }), true)
  assert.equal(isDraftCelebVoice({ label: '雷军·年度演讲·降噪' }), false)
  assert.equal(isDraftCelebVoice({ label: '自定义音色' }), false)
})

test('gallery hides celeb drafts by default', () => {
  const profiles = [
    { id: '1', label: '郭德纲', remote_voice_id: 'a', provider: 'dashscope', status: 'ready' },
    { id: '2', label: '黄渤·星空演讲·降噪', remote_voice_id: 'b', provider: 'dashscope', status: 'ready' },
    { id: '3', label: '罗永浩·大连·降噪', remote_voice_id: 'c', provider: 'dashscope', status: 'ready' },
    { id: '4', label: '刘震云·北大·降噪', remote_voice_id: 'e', provider: 'dashscope', status: 'ready' },
    { id: '5', label: '雷军·年度演讲·降噪', remote_voice_id: 'f', provider: 'dashscope', status: 'ready' },
    { id: '6', label: '我的克隆', remote_voice_id: 'd', provider: 'dashscope', status: 'ready' },
    { id: '7', label: '林志玲·十三邀·降噪', remote_voice_id: 'g', provider: 'dashscope', status: 'ready' },
  ]
  const visible = organizeVoiceProfiles(profiles)
  assert.deepEqual(visible.map(item => item.label), [
    '罗永浩·大连·降噪',
    '刘震云·北大·降噪',
    '雷军·年度演讲·降噪',
    '我的克隆',
  ])
  assert.equal(organizeVoiceProfiles(profiles, { showAll: true }).length, 7)
})

test('preview download uses friendly wav name', () => {
  assert.equal(previewUrlFor({
    id: 'p1',
    has_preview: true,
  }), '/api/voice/profiles/p1/preview')
  assert.equal(previewDownloadHref({
    id: 'p1',
    has_preview: true,
  }), '/api/voice/profiles/p1/preview?download=1')
  assert.equal(previewDownloadFilename({ label: '雷军·年度演讲·降噪' }), '雷军.wav')
  assert.equal(previewDownloadFilename({ label: '我的克隆' }), '我的克隆.wav')
  assert.equal(previewDownloadHref({ id: 'x' }), '')
})

test('雷军 stays selectable and is not confused with 雷军民', () => {
 const source = [{id:'hidden',label:'雷军·降噪'}, {id:'safe',label:'雷军民'}, {id:'other',label:'罗永浩·降噪'}]
 assert.deepEqual(organizeVoiceProfiles(source,{showAll:true}).map(x=>x.id).sort(), ['hidden','other','safe'])
 assert.equal(source.length,3)
})

test('business selectors recommend one ready version per provider and name without merging unnamed voices', async () => {
 const { recommendedVoiceProfiles } = await import('../src/voice-gallery.js')
 const profiles = [
  {id:'draft',label:'罗永浩',provider:'dashscope',status:'ready'},
  {id:'best',label:'罗永浩·大连·降噪',provider:'dashscope',status:'confirmed'},
  {id:'old',label:'罗永浩·另一版·降噪',provider:'dashscope',status:'ready'},
  {id:'other-provider',label:'罗永浩·降噪',provider:'other',status:'ready'},
  {id:'hidden',label:'雷军·降噪',provider:'dashscope',status:'ready'},
  {id:'pending',label:'待审核',provider:'dashscope',status:'pending'},
  {id:'unnamed-a',provider:'dashscope',status:'ready'},
  {id:'unnamed-b',provider:'dashscope',status:'ready'},
 ]
 assert.deepEqual(recommendedVoiceProfiles(profiles).map(p=>p.id).sort(),['best','hidden','other-provider','unnamed-a','unnamed-b'])
 assert.equal(profiles.length,8)
})

test('library origin separates design from clone and keeps unknown as clone', async () => {
 const { filterVoicesByOrigin, voiceOrigin, voiceOriginLabel, voiceCardBlurb, voiceAgentBinding, isRecommendedLibraryVoice } = await import('../src/voice-gallery.js')
 const voices = [
  { id: 'a', label: '克隆旁白', source: 'clone' },
  { id: 'b', label: '设计旁白', source: 'design' },
  { id: 'c', label: '未标注' },
 ]
 assert.equal(voiceOrigin(voices[1]), 'design')
 assert.equal(voiceOrigin(voices[2]), 'clone')
 assert.equal(voiceOriginLabel(voices[1]), '声音设计')
 assert.deepEqual(filterVoicesByOrigin(voices, 'design').map(item => item.id), ['b'])
 assert.deepEqual(filterVoicesByOrigin(voices, 'clone').map(item => item.id), ['a', 'c'])
 assert.equal(filterVoicesByOrigin(voices, 'all').length, 3)
 assert.equal(filterVoicesByOrigin(voices, 'reference').length, 3)
 assert.equal(voiceCardBlurb({ label: '刘震云·北大·降噪' }), '克制清醒，家常里带一点冷幽默。')
 assert.equal(voiceCardBlurb({ label: '自定义', source: 'design', styleTags: ['温暖', '陪伴'] }), '温暖 · 陪伴')
 assert.deepEqual(voiceAgentBinding({
  label: '雷军·年度演讲·降噪',
  personaId: 'leijun',
  memoryScopes: ['user', 'memory', 'conversation'],
 }), {
  personaId: 'leijun',
  skill: '雷军 Skill',
  memory: ['偏好', '长期记忆', '当前对话'],
  label: '记忆：偏好、长期记忆、当前对话 · 雷军 Skill',
 })
 assert.equal(isRecommendedLibraryVoice({ label: '雷军·年度演讲·降噪' }), true)
 assert.equal(isRecommendedLibraryVoice({ label: '我的克隆' }), false)
})

test('design service caption stays visible and uses friendly names', () => {
  assert.equal(voiceServiceLabel('dashscope'), '通义语音')
  assert.equal(voiceServiceLabel('listenhub'), 'ListenHub 语音')
  assert.equal(voiceServiceLabel('gemini'), 'Gemini Audio')
  assert.equal(voiceServiceLabel('local-audiocpp'), '本地语音模型')
  assert.equal(isStudioReadyProfile({ status: 'ready', provider: 'listenhub' }), true)
  assert.equal(isStudioReadyProfile({ status: 'ready', provider: 'gemini' }), true)
  assert.equal(isStudioReadyProfile({ status: 'ready', provider: 'fish' }), true)
  assert.equal(isStudioReadyProfile({ status: 'ready', provider: 'minimax' }), true)
  assert.equal(designServiceCaption(null), '尚未连接声音设计服务')
  assert.equal(designServiceCaption({ id: 'dashscope' }), '通义语音 · CosyVoice')
  assert.equal(
    designServiceCaption({ id: 'dashscope', design_model: 'qwen-audio-3.1-tts-plus' }),
    '通义语音 · Qwen Audio 3.1 Plus',
  )
  assert.equal(
    designServiceCaption({ id: 'minimax', design_model: 'speech-2.8-hd' }),
    '海螺语音 · Speech 2.8 HD',
  )
  assert.equal(designModelChipLabel('qwen-audio-3.1-tts-plus'), '3.1 Plus')
  assert.equal(designModelChipLabel('speech-2.8-hd'), '2.8 HD')
  assert.equal(designModelChipLabel('cosyvoice-v3.5-plus'), 'Cosy v3.5 Plus')
  assert.equal(
    designServiceCaption({ id: 'dashscope', design_model: 'cosyvoice-v3.5-plus' }),
    '通义语音 · CosyVoice v3.5 Plus',
  )
})
