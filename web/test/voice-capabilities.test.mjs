import assert from 'node:assert/strict'
import test from 'node:test'
import {
  readVoiceCapabilities,
  voiceCapabilityStateLabel,
  voiceCapabilityVerificationLabel,
} from '../src/voice-capabilities.js'

test('voice capability client reads foundational runtime truth from the speech API', async () => {
  const capabilities = await readVoiceCapabilities(async (url, options) => {
    assert.match(url, /\/api\/speech\/capabilities$/)
    assert.equal(options.cache, 'no-store')
    return {
      ok: true,
      json: async () => ({
        foundations: [{
          id: 'speech.kws',
          label: '关键词唤醒',
          terms: ['KWS', 'Wake Word'],
          state: 'configured',
          provider: 'sherpa-onnx',
          lifecycle: { configured: true, verified: false },
        }],
      }),
    }
  })

  assert.equal(capabilities.length, 1)
  assert.equal(capabilities[0].id, 'speech.kws')
  assert.equal(voiceCapabilityStateLabel(capabilities[0]), '已配置 · 待实测')
})

test('voice capability labels preserve integrated, verified, and client-dependent states', () => {
  assert.equal(voiceCapabilityStateLabel({ state: 'integrated' }), '已接入 · 未配置')
  assert.equal(voiceCapabilityStateLabel({ state: 'verified' }), '已实测')
  assert.equal(voiceCapabilityStateLabel({ state: 'integrated', availability: 'client-dependent' }), '取决于客户端')
  assert.equal(voiceCapabilityStateLabel({ state: 'verified', availability: 'client-dependent' }), '已实测 · 客户端能力')
  assert.equal(voiceCapabilityStateLabel({ state: 'verified', availability: 'inactive' }), '已实测 · 当前未启用')
  assert.equal(voiceCapabilityStateLabel({ state: 'configured', availability: 'inactive' }), '已配置 · 当前未启用')
  assert.equal(voiceCapabilityVerificationLabel({
    state: 'verified',
    verifiedAt: '2026-10-03T08:00:00.000Z',
    evidence: 'speech-api:transcribe:completed',
    verifiedProvider: 'dashscope',
  }), '实测证据：2026-10-03T08:00:00.000Z · speech-api:transcribe:completed · dashscope')
})
