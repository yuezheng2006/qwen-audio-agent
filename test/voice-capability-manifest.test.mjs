import assert from 'node:assert/strict'
import test from 'node:test'
import { buildVoiceCapabilityManifest } from '../shared/voice-capability-manifest.mjs'

test('voice capability manifest distinguishes foundational speech capabilities and lifecycle truth', () => {
  const capabilities = buildVoiceCapabilityManifest({
    config: {
      audioProvider: 'cascade',
      wakeWordEnabled: true,
      cascade: {
        stt: {
          provider: 'dashscope',
          model: 'qwen-audio-3.0-asr-flash-streaming',
          apiKey: 'configured-in-test',
        },
      },
    },
    platform: 'darwin',
    verification: {
      'speech.asr': {
        verified: true,
        checkedAt: '2026-10-03T08:00:00.000Z',
        evidence: 'fixture://asr-reference',
      },
    },
  })

  const byId = new Map(capabilities.map(capability => [capability.id, capability]))
  assert.deepEqual([...byId.keys()], [
    'speech.asr',
    'speech.kws',
    'speech.vad',
    'speech.aec',
  ])
  assert.deepEqual(byId.get('speech.asr').terms, ['STT', 'ASR'])
  assert.equal(byId.get('speech.asr').provider, 'dashscope')
  assert.deepEqual(byId.get('speech.asr').lifecycle, {
    supported: true,
    integrated: true,
    configured: true,
    verified: true,
  })
  assert.equal(byId.get('speech.asr').state, 'verified')
  assert.equal(byId.get('speech.asr').availability, 'active')
  assert.equal(byId.get('speech.asr').verifiedAt, '2026-10-03T08:00:00.000Z')
  assert.equal(byId.get('speech.kws').provider, 'sherpa-onnx')
  assert.equal(byId.get('speech.kws').dataBoundary, 'local')
  assert.equal(byId.get('speech.kws').availability, 'client-dependent')
  assert.equal(byId.get('speech.kws').lifecycle.configured, false)
  assert.equal(byId.get('speech.vad').provider, 'energy-vad')
  assert.equal(byId.get('speech.aec').provider, 'client-dependent')
  assert.equal(byId.get('speech.aec').availability, 'client-dependent')
  assert.equal(byId.get('speech.aec').lifecycle.configured, false)
  assert.equal(byId.get('speech.aec').lifecycle.verified, false)
})

test('voice capability manifest reports disabled or platform-dependent foundations honestly', () => {
  const capabilities = buildVoiceCapabilityManifest({
    config: {
      frontendMode: 'cascade',
      wakeWordEnabled: false,
      cascade: { stt: { provider: 'faster-whisper', url: '' } },
    },
    platform: 'linux',
  })
  const byId = new Map(capabilities.map(capability => [capability.id, capability]))

  assert.equal(byId.get('speech.asr').state, 'integrated')
  assert.equal(byId.get('speech.kws').state, 'integrated')
  assert.equal(byId.get('speech.aec').state, 'integrated')
  assert.equal(byId.get('speech.aec').availability, 'client-dependent')
  assert.equal(byId.get('speech.aec').lifecycle.configured, false)
  assert.match(byId.get('speech.aec').limitation, /客户端|平台/)
})

test('verified requires a timestamped evidence receipt', () => {
  const [asr] = buildVoiceCapabilityManifest({
    config: {
      audioProvider: 'cascade',
      cascade: { stt: { provider: 'dashscope', model: 'asr', apiKey: 'configured' } },
    },
    verification: {
      'speech.asr': { verified: true },
    },
  })

  assert.equal(asr.lifecycle.verified, false)
  assert.equal(asr.state, 'configured')
  assert.equal(asr.verifiedAt, null)
})

test('standalone ASR configuration is not described as the active path for end-to-end realtime', () => {
  const [asr] = buildVoiceCapabilityManifest({
    config: {
      audioProvider: 'google-live',
      cascade: {
        stt: { provider: 'dashscope', model: 'qwen-audio-asr', apiKey: 'configured' },
      },
    },
  })

  assert.equal(asr.provider, 'dashscope')
  assert.equal(asr.lifecycle.configured, true)
  assert.equal(asr.availability, 'inactive')
  assert.match(asr.limitation, /当前端到端实时通道不使用独立 ASR/)
})
