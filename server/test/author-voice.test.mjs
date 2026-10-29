import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CURATED_CELEB_NAMES,
  DEMOTED_CELEB_NAMES,
  resolveAuthorVoice,
  serializeVoiceMatch,
  authorNameCandidates,
} from '../src/voice/studio/author-voice.mjs'

const profiles = [
  {
    id: 'liu',
    label: '刘震云·北大·降噪',
    provider: 'dashscope',
    remoteId: 'voice-liu-dn',
    status: 'ready',
    favorite: false,
  },
  {
    id: 'liu-draft',
    label: '刘震云·试稿',
    provider: 'dashscope',
    remoteId: 'voice-liu-draft',
    status: 'ready',
  },
  {
    id: 'gdg',
    label: '郭德纲·划船',
    provider: 'dashscope',
    remoteId: 'voice-gdg-dn',
    status: 'ready',
  },
  {
    id: 'luo',
    label: '罗永浩·大连·降噪',
    provider: 'dashscope',
    remoteId: 'voice-luo-dn',
    status: 'confirmed',
    favorite: true,
  },
]

test('resolveAuthorVoice matches 马云 and 单田芳 denoise profiles', () => {
  const extra = [
    ...profiles,
    {
      id: 'mayun',
      label: '马云·早期演讲·降噪',
      provider: 'dashscope',
      remoteId: 'voice-mayun-dn',
      status: 'confirmed',
    },
    {
      id: 'shan',
      label: '单田芳·白眉大侠·降噪',
      provider: 'dashscope',
      remoteId: 'voice-shan-dn',
      status: 'ready',
    },
  ]
  assert.ok(CURATED_CELEB_NAMES.includes('马云'))
  assert.ok(CURATED_CELEB_NAMES.includes('单田芳'))
  assert.ok(CURATED_CELEB_NAMES.includes('郭德纲'))
  assert.ok(CURATED_CELEB_NAMES.includes('赵本山'))
  assert.ok(CURATED_CELEB_NAMES.includes('赵丽蓉'))
  assert.equal(DEMOTED_CELEB_NAMES.includes('郭德纲'), false)
  assert.equal(resolveAuthorVoice({ author: '马云', profiles: extra }).profile.id, 'mayun')
  assert.equal(resolveAuthorVoice({ author: '单田芳', profiles: extra }).profile.id, 'shan')
})

test('authorNameCandidates splits co-authors', () => {
  assert.deepEqual(authorNameCandidates('刘震云 / 某某译'), ['刘震云', '某某译'])
})

test('resolveAuthorVoice matches 刘震云 to denoise profile', () => {
  const result = resolveAuthorVoice({ author: '刘震云', profiles })
  assert.equal(result.match_type, 'author')
  assert.equal(result.fallback, false)
  assert.equal(result.profile.id, 'liu')
  assert.match(result.message, /刘震云/)
})

test('resolveAuthorVoice prefers denoise over draft for same author', () => {
  const result = resolveAuthorVoice({
    author: '刘震云著',
    profiles: [
      profiles[1],
      profiles[0],
    ],
  })
  assert.equal(result.profile.id, 'liu')
})

test('resolveAuthorVoice matches 郭德纲 denoise and skips the 划船 draft', () => {
  const extra = [
    ...profiles,
    {
      id: 'gdg-final',
      label: '郭德纲·专访·降噪',
      provider: 'dashscope',
      remoteId: 'voice-gdg-final',
      status: 'ready',
    },
  ]
  const blocked = resolveAuthorVoice({ author: '郭德纲', profiles })
  assert.equal(blocked.match_type, 'none')
  const allowed = resolveAuthorVoice({
    author: '郭德纲',
    profiles,
    allowDraftCelebs: true,
  })
  assert.equal(allowed.profile.id, 'gdg')
  assert.equal(resolveAuthorVoice({ author: '郭德纲', profiles: extra }).profile.id, 'gdg-final')
})

test('resolveAuthorVoice matches 罗永浩', () => {
  const result = resolveAuthorVoice({ author: '罗永浩', profiles })
  assert.equal(result.profile.id, 'luo')
})

test('resolveAuthorVoice falls back when no author match', () => {
  const result = resolveAuthorVoice({
    author: '余华',
    profiles,
    fallbackVoice: 'default-voice',
  })
  assert.equal(result.match_type, 'fallback')
  assert.equal(result.fallback, true)
  assert.equal(result.profile.remoteId, 'default-voice')
})

test('serializeVoiceMatch exposes remote_voice_id', () => {
  const result = resolveAuthorVoice({ author: '刘震云', profiles })
  const json = serializeVoiceMatch(result)
  assert.equal(json.remote_voice_id, 'voice-liu-dn')
  assert.equal(json.friendly_name, '刘震云')
  assert.equal(json.profile_id, 'liu')
})

test('explicit profileId wins over author', () => {
  const result = resolveAuthorVoice({
    author: '刘震云',
    profileId: 'luo',
    profiles,
  })
  assert.equal(result.match_type, 'profile_id')
  assert.equal(result.profile.id, 'luo')
})

test('local clone without a remote ID resolves explicitly and by label', () => {
  for (const field of ['voiceLocator', 'voice_locator']) {
    const profile = { id: 'local-child', label: 'Eason · 原声 v1', status: 'ready', provider: 'local-audiocpp', targetModel: 'qwen3-tts-base-0.6b-q8', [field]: { type: 'reference-sample', sample_ref: '/private/reference.wav', transcript: '参考文本' } }
    const selected = resolveAuthorVoice({ profiles: [profile], profileId: profile.id, fallbackVoice: 'cloud-default' })
    assert.equal(selected.profile, profile)
    assert.equal(selected.fallback, false)
    assert.equal(resolveAuthorVoice({ profiles: [profile], author: 'Eason' }).profile, profile)
  }
})

test('explicit missing or unusable profile never silently falls back to cloud', () => {
  const local = { id: 'local', provider: 'local-audiocpp', status: 'ready', targetModel: 'base', voiceLocator: { type: 'reference-sample', sampleRef: '/reference.wav' } }
  for (const profile of [null, { ...local, status: 'failed' }, { ...local, status: 'draft' }, { ...local, targetModel: '' }, { ...local, voiceLocator: { type: 'reference-sample' } }, { id: 'local', provider: 'dashscope', remoteId: 'remote', status: 'cloning' }]) {
    const result = resolveAuthorVoice({ profiles: profile ? [profile] : [], profileId: 'local', fallbackVoice: 'cloud-default' })
    assert.equal(result.profile, null)
    assert.equal(result.fallback, false)
  }
})
