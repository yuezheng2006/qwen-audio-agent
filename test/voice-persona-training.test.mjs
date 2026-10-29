import assert from 'node:assert/strict'
import test from 'node:test'
import {
  enrichVoiceProfileTraining,
  voiceTrainingFromLabel,
} from '../shared/voice-persona-training.mjs'

test('voice training maps gallery labels to persona slices', () => {
  assert.equal(voiceTrainingFromLabel('马云·早期演讲·降噪').personaId, 'mayun')
  assert.equal(voiceTrainingFromLabel('峰哥·复刻·降噪').personaId, 'fengge')
  assert.equal(voiceTrainingFromLabel('刘强东·牛津·降噪').personaId, 'liuqiangdong')
  assert.equal(voiceTrainingFromLabel('马化腾·港大·降噪').personaId, 'mahuateng')
  assert.equal(voiceTrainingFromLabel('张一鸣·机器之心·降噪').personaId, 'zhangyiming')
  assert.equal(voiceTrainingFromLabel('郭德纲·专访·降噪').personaId, 'guodegang')
  assert.equal(voiceTrainingFromLabel('赵本山·演讲·降噪').personaId, 'zhaobenshan')
  assert.equal(voiceTrainingFromLabel('赵本山·鲁豫·降噪').personaId, 'zhaobenshan')
  assert.equal(voiceTrainingFromLabel('赵丽蓉·包装·降噪').personaId, 'zhaolirong')
  assert.equal(voiceTrainingFromLabel('自定义音色'), null)
})

test('enrichment fills empty training fields and keeps explicit values', () => {
  const filled = enrichVoiceProfileTraining({
    label: '罗永浩·大连·降噪',
    personaId: null,
    styleTags: [],
    memoryScopes: [],
  })
  assert.equal(filled.personaId, 'luoyonghao')
  assert.deepEqual(filled.styleTags, ['直接', '产品', '自嘲'])
  assert.deepEqual(filled.memoryScopes, ['user', 'memory', 'conversation'])
  const kept = enrichVoiceProfileTraining({
    label: '罗永浩·大连·降噪',
    personaId: 'custom',
    styleTags: ['已有'],
    memoryScopes: ['user'],
  })
  assert.equal(kept.personaId, 'custom')
  assert.deepEqual(kept.styleTags, ['已有'])
  assert.deepEqual(kept.memoryScopes, ['user'])
})
