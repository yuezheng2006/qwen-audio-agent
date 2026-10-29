import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clampClipRange,
  encodeWav,
  formatRecordingTime,
  selectRecorderMimeType,
} from '../src/voice-recorder.js'
import {
  CLONE_GUIDE_TIPS,
  CLONE_PAGE_SUMMARY,
  cloneCallHint,
  cloneOrbState,
  formatCloneTimer,
} from '../src/clone-call.js'

test('selectRecorderMimeType chooses the first supported browser format', () => {
  assert.equal(
    selectRecorderMimeType(type => type === 'audio/mp4', ['audio/webm', 'audio/mp4']),
    'audio/mp4',
  )
  assert.equal(selectRecorderMimeType(() => false, ['audio/webm']), '')
})

test('formatRecordingTime keeps a stable mm:ss display', () => {
  assert.equal(formatRecordingTime(0), '0:00')
  assert.equal(formatRecordingTime(65.9), '1:05')
  assert.equal(formatRecordingTime(-1), '0:00')
})

test('clone guide copy matches Omni clone, not a free-speech call stage', () => {
  assert.equal(CLONE_PAGE_SUMMARY, '按稿朗读约 10 秒，录音会自动停止。')
  assert.deepEqual(CLONE_GUIDE_TIPS.map(item => item.title), [
    '录制你自己的声音',
    '选择安静的环境',
    '口齿清晰',
  ])
})

test('clone call timer and orb follow Omni Chat chrome', () => {
  assert.equal(formatCloneTimer(0), '00:00 / 00:10')
  assert.equal(formatCloneTimer(3, 15), '00:03 / 00:15')
  assert.equal(formatCloneTimer(65.9, 90), '01:05 / 01:30')
  assert.equal(cloneCallHint({}), '点按开始')
  assert.equal(cloneCallHint({ recording: true }), '我在听')
  assert.equal(cloneCallHint({ busy: true }), '准备中')
  assert.equal(cloneCallHint({ hasSample: true }), '样本已录入')
  assert.equal(cloneCallHint({ sourceMode: 'upload' }), '选择文件')
  assert.equal(cloneOrbState({ recording: true }), 'listening')
  assert.equal(cloneOrbState({ busy: true }), 'thinking')
  assert.equal(cloneOrbState({ hasSample: true }), 'talking')
  assert.equal(cloneOrbState({}), 'idle')
})

test('clampClipRange keeps the selected segment inside the recording', () => {
  assert.deepEqual(clampClipRange(-2, 9, 7), {
    start: 0,
    end: 7,
    duration: 7,
  })
  assert.deepEqual(clampClipRange(5, 2, 7), {
    start: 5,
    end: 5,
    duration: 0,
  })
})

test('encodeWav emits a clipped PCM16 mono wav', async () => {
  const samples = Float32Array.from([-.5, 0, .5, 1])
  const wav = encodeWav({
    sampleRate: 4,
    duration: 1,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  }, .25, .75)
  const bytes = new Uint8Array(await wav.arrayBuffer())
  assert.equal(wav.type, 'audio/wav')
  assert.equal(bytes.length, 48)
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'RIFF')
  assert.equal(String.fromCharCode(...bytes.slice(8, 12)), 'WAVE')
  assert.equal(new DataView(bytes.buffer).getUint32(40, true), 4)
})

test('decodeAudioClip converts source audio into WAV and closes its context', async () => {
  const { decodeAudioClip } = await import('../src/voice-recorder.js')
  let closed = false
  class Context {
    async decodeAudioData() {
      return { sampleRate: 4, length: 4, duration: 1, numberOfChannels: 1, getChannelData: () => new Float32Array(4) }
    }
    async close() { closed = true }
  }
  const wav = await decodeAudioClip(new Blob(['source'], { type: 'audio/webm' }), 0, .5, Context)
  assert.equal(wav.type, 'audio/wav')
  assert.equal(wav.size, 48)
  assert.equal(closed, true)
})

test('decodeAudioClip closes its context when decoding fails', async () => {
  const { decodeAudioClip } = await import('../src/voice-recorder.js')
  let closed = false
  class Context {
    async decodeAudioData() { throw new Error('invalid audio') }
    async close() { closed = true }
  }
  await assert.rejects(decodeAudioClip(new Blob(['bad']), 0, 1, Context), /invalid audio/)
  assert.equal(closed, true)
})
