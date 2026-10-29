import assert from 'node:assert/strict'
import test from 'node:test'
import { VoiceCapabilityRuntime } from '../src/voice/voice-capability-runtime.mjs'

test('voice capability runtime keeps one timestamped verification source for API and Agent', () => {
  const runtime = new VoiceCapabilityRuntime({
    config: {
      audioProvider: 'cascade',
      cascade: { stt: { provider: 'dashscope', model: 'asr', apiKey: 'configured' } },
    },
    now: () => new Date('2026-10-03T09:30:00.000Z'),
  })

  assert.equal(runtime.manifest()[0].lifecycle.verified, false)
  assert.equal(runtime.record('speech.asr', { evidence: 'realtime:cascade:transcript' }), true)
  assert.equal(runtime.record('speech.unknown', { evidence: 'ignored' }), false)

  const apiManifest = runtime.manifest()
  const agentManifest = runtime.manifest()
  assert.deepEqual(agentManifest, apiManifest)
  assert.equal(apiManifest[0].lifecycle.verified, true)
  assert.equal(apiManifest[0].verifiedAt, '2026-10-03T09:30:00.000Z')
  assert.equal(apiManifest[0].evidence, 'realtime:cascade:transcript')
  assert.equal(apiManifest[0].verifiedProvider, 'dashscope')
  assert.equal(runtime.manifest({ activeProvider: 'google-live' })[0].availability, 'inactive')
})

test('VAD receipts are independent for each realtime provider', () => {
  let tick = 0
  const runtime = new VoiceCapabilityRuntime({
    config: { audioProvider: 'cascade', cascade: { stt: {} } },
    now: () => new Date(1_800_000_000_000 + tick++ * 1_000),
  })

  assert.equal(runtime.record('speech.vad', {
    provider: 'google-live',
    evidence: 'realtime:google-live:speech-boundary',
  }), true)
  assert.equal(runtime.manifest({ activeProvider: 'google-live' })[2].lifecycle.verified, true)
  assert.equal(runtime.manifest({ activeProvider: 'cascade' })[2].lifecycle.verified, false)

  assert.equal(runtime.record('speech.vad', {
    provider: 'cascade',
    evidence: 'realtime:cascade:speech-boundary',
  }), true)
  assert.equal(runtime.manifest({ activeProvider: 'cascade' })[2].lifecycle.verified, true)
  assert.equal(runtime.manifest()[2].verifiedProvider, 'cascade')
})
