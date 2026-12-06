import test from 'node:test'
import assert from 'node:assert/strict'
import { qwenAudioLiveProvider } from '../src/voice/providers/qwen-audio-live.mjs'
import { validateRealtimeProvider } from '../src/voice/providers/registry.mjs'
import { createQwenAudioLiveProtocol } from '../src/voice/providers/qwen-audio-live-protocol.mjs'

test('Qwen Audio Live is a valid independent realtime provider', () => {
  assert.equal(validateRealtimeProvider(qwenAudioLiveProvider), qwenAudioLiveProvider)
  assert.equal(qwenAudioLiveProvider.inputSampleRate, 16000)
  assert.equal(qwenAudioLiveProvider.outputSampleRate, 24000)
})

test('Qwen Audio Live configures product model and duplex preview session', () => {
  const session = qwenAudioLiveProvider.buildSession({ agentContext: {} })
  assert.equal(session.model, 'qwen-audio-4.0-realtime-preview')
  assert.deepEqual(session.turn_detection, { type: 'duplex' })
  assert.deepEqual(session.delegation, { type: 'client' })
})

test('Qwen Audio Live protocol maps audio and transcript deltas to gateway events', () => {
  const emitted = []
  const protocol = createQwenAudioLiveProtocol({ emit: event => emitted.push(event) })
  assert.deepEqual(protocol.audioAppend('AQID'), { type: 'session.input_audio.append', audio: 'AQID' })
  const input = protocol.normalizeIncoming({ type: 'session.input_transcript.delta', delta: 'hello' })
  assert.equal(input.type, 'conversation.item.input_audio_transcription.delta')
  const output = protocol.normalizeIncoming({ type: 'session.output_transcript.delta', delta: 'hi' })
  assert.equal(output.type, 'response.output_audio_transcript.delta')
  assert.equal(emitted[0].type, 'response.created')
})

test('Qwen Audio Live waits for session.created before the gateway sends session.update', () => {
  const protocol = createQwenAudioLiveProtocol()
  assert.equal(protocol.connectionMessages, undefined)
  assert.deepEqual(protocol.sessionUpdate({ model: 'qwen-audio-4.0-realtime-preview' }), {
    type: 'session.update', session: { model: 'qwen-audio-4.0-realtime-preview' },
  })
})
