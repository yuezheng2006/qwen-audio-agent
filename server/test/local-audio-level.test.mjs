import test from 'node:test'
import assert from 'node:assert/strict'
import { levelPcm16Wav } from '../src/voice/local-runtime/audio-level.mjs'
import { wav } from './fixtures/pcm-wav.mjs'
test('constant gain aligns quiet and normal speech-like PCM while preserving original and header', () => {
  for (const amplitude of [0.03, 0.2, 0.6]) {
    const input = wav(amplitude, 2), original = Buffer.from(input)
    const result = levelPcm16Wav(input)
    assert.deepEqual(input, original)
    assert.deepEqual(result.audio.subarray(0, 44), input.subarray(0, 44))
    assert.equal(result.audio.length, input.length)
    assert.ok(Math.abs(result.level.outputRmsDb + 20) < 0.001)
    for (let i = 44; i < input.length; i += 2) assert.ok(Math.abs(result.audio.readInt16LE(i) - input.readInt16LE(i) * 10 ** (result.level.gainDb / 20)) <= 0.5)
  }
})
test('limits boosts and peak amplitude without compression', () => {
  assert.equal(levelPcm16Wav(wav(0.005)).level.gainDb, 18)
  const input = wav(0.02); input.writeInt16LE(32767, 100)
  const result = levelPcm16Wav(input)
  assert.equal(result.level.peakLimited, true)
  let max=0;for(let i=44;i<result.audio.length;i+=2)max=Math.max(max,Math.abs(result.audio.readInt16LE(i)))
  assert.ok(max/32768 <= 10 ** (-1/20) + 1/32768)
})
test('silence, near-silence and unsupported inputs are left intact with an explicit reason', () => {
  for(const input of [wav(0),wav(0.0001),Buffer.from('invalid audio')]) {
    const result=levelPcm16Wav(input);assert.equal(result.level.applied,false);assert.equal(result.audio,input)
  }
  const malformed=wav(0.2);malformed.writeUInt32LE(0xffffffff,40)
  assert.equal(levelPcm16Wav(malformed).level.reason,'invalid_chunks')
})

test('reference policy preserves normal recordings byte-for-byte and only boosts quiet references', () => {
  const normal = wav(0.2)
  const kept = levelPcm16Wav(normal, { onlyBelowDb: -30 })
  assert.equal(kept.audio, normal); assert.equal(kept.level.reason, 'within_reference_range')
  assert.equal(levelPcm16Wav(wav(0.02), { onlyBelowDb: -30 }).level.applied, true)
})
