import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectCloneSample } from '../src/clone-sample-quality.js'
function audio(samples, rate = 16000) {
  const data = samples.map(values => Float32Array.from(values))
  return { sampleRate: rate, length: data[0].length, numberOfChannels: data.length, getChannelData: index => data[index] }
}
const tone = (seconds = 1, amplitude = .15) => Array.from({ length: 16000 * seconds }, (_, index) => amplitude * Math.sin(2 * Math.PI * 230 * index / 16000))
test('clean audio checks signals without claiming identity or quality', () => {
  const result = inspectCloneSample(audio([tone()]))
  assert.equal(result.status, 'checked'); assert.equal(result.duration, 1)
  assert.ok(result.metrics.rmsDb < -15 && result.metrics.rmsDb > -25)
})
test('silence, corrupt samples and excessive decoded duration are blocked', () => {
  assert.equal(inspectCloneSample(audio([Array(1000).fill(0)])).status, 'blocked')
  assert.equal(inspectCloneSample(audio([[NaN, .1]])).status, 'blocked')
  assert.equal(inspectCloneSample({ sampleRate: 16000, length: 16000 * 121, numberOfChannels: 1 }).status, 'blocked')
})
test('quiet and clipped samples receive actionable warnings', () => {
  const quiet = inspectCloneSample(audio([tone(1, .002)]))
  assert.equal(quiet.status, 'warning'); assert.match(quiet.messages.join(''), /音量偏低/)
  const clipped = inspectCloneSample(audio([Array(1000).fill(1)]))
  assert.equal(clipped.status, 'warning'); assert.match(clipped.messages.join(''), /削波/)
})
test('opposite-phase stereo is not mistaken for silence', () => {
  const values = tone()
  const result = inspectCloneSample(audio([values, values.map(value => -value)]))
  assert.equal(result.status, 'checked'); assert.ok(result.metrics.activeSeconds > .9)
})
