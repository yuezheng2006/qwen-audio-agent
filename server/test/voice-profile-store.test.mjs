import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createVoiceProfileStore } from '../src/voice/studio/profile-store.mjs'
import { serializeProfile } from '../src/voice/studio/types.mjs'

test('voice profile store upsert list and serialize remote_voice_id', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-profiles-'))
  try {
    const store = createVoiceProfileStore({ dir })
    const row = store.upsert('owner', {
      label: '沉稳男声',
      source: 'preset',
      presetId: 'demo-calm-male',
      provider: 'dashscope',
      remoteId: 'voice-abc',
      status: 'ready',
    })
    assert.ok(row.id)
    assert.equal(store.list('owner').length, 1)
    assert.equal(store.get('owner', row.id).remoteId, 'voice-abc')
    const json = serializeProfile(row)
    assert.equal(json.remote_voice_id, 'voice-abc')
    assert.equal('remoteId' in json, false)
    assert.equal(json.runtime, 'remote')
    assert.deepEqual(json.capabilities, ['speech.synthesize'])
    assert.deepEqual(json.sample_refs, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('voice profiles persist discriminated remote, reference, preset, and designed locators', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-profile-locators-'))
  try {
    const store = createVoiceProfileStore({ dir })
    const inputs = [
      { id: 'remote', remoteId: 'voice-1' },
      { id: 'reference', voiceLocator: { type: 'reference-sample', sampleRef: 'sample-1', transcript: '你好' } },
      { id: 'preset', voiceLocator: { type: 'preset-speaker', speaker: 'Vivian' } },
      { id: 'designed', voiceLocator: { type: 'designed-voice', description: '温暖沉稳的女声' } },
    ]
    for (const input of inputs) store.upsert('owner', { label: input.id, ...input })
    const profiles = createVoiceProfileStore({ dir }).list('owner')
    assert.equal(profiles[0].voiceLocator.type, 'remote-id')
    assert.equal(profiles[0].voiceLocator.id, 'voice-1')
    assert.deepEqual(profiles.slice(1).map(item => item.voiceLocator.type), [
      'reference-sample',
      'preset-speaker',
      'designed-voice',
    ])
    assert.deepEqual(serializeProfile(profiles[1]).voice_locator, {
      type: 'reference-sample',
      sample_ref: 'sample-1',
      transcript: '你好',
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('voice profile store removes one local asset without affecting other profiles', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-profiles-delete-'))
  try {
    const store = createVoiceProfileStore({ dir })
    store.upsert('owner', { id: 'keep', label: 'Keep', provider: 'local' })
    store.upsert('owner', { id: 'remove', label: 'Remove', provider: 'local' })
    assert.equal(store.remove('owner', 'remove').id, 'remove')
    assert.equal(store.remove('owner', 'missing'), null)
    assert.deepEqual(store.list('owner').map(item => item.id), ['keep'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('voice profile store persists persona binding and memory scopes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-profiles-persona-'))
  try {
    const store = createVoiceProfileStore({ dir })
    const row = store.upsert('owner', {
      label: '峰哥风格',
      personaId: 'fengge',
      styleTags: ['纪实', '松弛', '纪实'],
      memoryScopes: ['user', 'conversation', 'user'],
    })
    assert.equal(row.personaId, 'fengge')
    assert.deepEqual(row.styleTags, ['纪实', '松弛'])
    assert.deepEqual(row.memoryScopes, ['user', 'conversation'])
    const reloaded = createVoiceProfileStore({ dir }).get('owner', row.id)
    assert.equal(reloaded.personaId, 'fengge')
    assert.deepEqual(reloaded.memoryScopes, ['user', 'conversation'])
    const json = serializeProfile(reloaded)
    assert.equal(json.personaId, 'fengge')
    assert.deepEqual(json.styleTags, ['纪实', '松弛'])
    assert.deepEqual(json.memoryScopes, ['user', 'conversation'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('voice profile store fills missing persona training from a known gallery label', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voice-profiles-training-'))
  try {
    const store = createVoiceProfileStore({ dir })
    const row = store.upsert('owner', {
      label: '马云·早期演讲·降噪',
      provider: 'dashscope',
      remoteId: 'voice-mayun',
      status: 'ready',
    })
    assert.equal(row.personaId, 'mayun')
    assert.deepEqual(row.styleTags, ['愿景', '故事', '激情'])
    assert.deepEqual(row.memoryScopes, ['user', 'memory', 'conversation'])
    const json = serializeProfile({ ...row, personaId: null, styleTags: [], memoryScopes: [] })
    assert.equal(json.personaId, 'mayun')
    assert.deepEqual(json.styleTags, ['愿景', '故事', '激情'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
