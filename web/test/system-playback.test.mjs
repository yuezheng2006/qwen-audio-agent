import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CAPTURE_SYSTEM_PLAYBACK,
  isLikelyLoopbackInput,
  planSystemPlaybackCapture,
  resolveCaptureRequest,
  systemPlaybackConstraints,
  systemPlaybackGuidance,
} from '../../shared/system-playback.mjs'
import { acquireSystemPlaybackStream } from '../src/audio-devices.js'

const mic = { kind: 'audioinput', deviceId: 'mic-1', label: 'MacBook Pro Microphone' }
const blackhole = { kind: 'audioinput', deviceId: 'bh-2', label: 'BlackHole 2ch' }
const cable = { kind: 'audioinput', deviceId: 'vb-1', label: 'CABLE Output (VB-Audio Virtual Cable)' }
const monitor = { kind: 'audioinput', deviceId: 'mon-1', label: 'Monitor of Built-in Audio Analog Stereo' }
const blank = { kind: 'audioinput', deviceId: 'hidden-1', label: '' }

test('loopback labels are recognized and ordinary microphones are not', () => {
  assert.equal(isLikelyLoopbackInput(blackhole), true)
  assert.equal(isLikelyLoopbackInput(cable), true)
  assert.equal(isLikelyLoopbackInput(monitor), true)
  assert.equal(isLikelyLoopbackInput({ kind: 'audioinput', label: 'Stereo Mix (Realtek)' }), true)
  assert.equal(isLikelyLoopbackInput(mic), false)
  assert.equal(isLikelyLoopbackInput({ kind: 'audiooutput', label: 'BlackHole 2ch' }), false)
  assert.equal(isLikelyLoopbackInput(blank), false)
})

test('playback capture stays closed until a real loopback input exists', () => {
  const darwin = planSystemPlaybackCapture({ devices: [mic], platform: 'darwin' })
  assert.equal(darwin.status, 'unavailable')
  assert.match(darwin.guidance, /ScreenCaptureKit/)
  assert.doesNotMatch(darwin.guidance, /已安装 BlackHole|BlackHole 已安装/)
  assert.match(systemPlaybackGuidance('win32'), /WASAPI/)
  assert.match(systemPlaybackGuidance('linux'), /PulseAudio/)

  const onlyMic = resolveCaptureRequest({
    capture: CAPTURE_SYSTEM_PLAYBACK,
    devices: [mic],
    platform: 'darwin',
  })
  assert.equal(onlyMic.kind, 'reject')
  assert.equal(onlyMic.deviceId, undefined)

  const hidden = planSystemPlaybackCapture({ devices: [blank], platform: 'darwin' })
  assert.equal(hidden.status, 'needs-labels')

  const many = planSystemPlaybackCapture({ devices: [blackhole, cable], platform: 'win32' })
  assert.equal(many.status, 'choose')
  assert.equal(resolveCaptureRequest({
    capture: CAPTURE_SYSTEM_PLAYBACK,
    devices: [blackhole, cable],
    platform: 'win32',
  }).kind, 'reject')
})

test('a single loopback input is selected and an explicit device is not replaced by the microphone', () => {
  const auto = resolveCaptureRequest({
    capture: CAPTURE_SYSTEM_PLAYBACK,
    devices: [mic, blackhole],
    platform: 'darwin',
  })
  assert.equal(auto.kind, CAPTURE_SYSTEM_PLAYBACK)
  assert.equal(auto.deviceId, 'bh-2')

  const explicit = planSystemPlaybackCapture({
    devices: [mic, blackhole],
    selectedDeviceId: 'mic-1',
    platform: 'darwin',
  })
  assert.equal(explicit.status, 'ready')
  assert.equal(explicit.deviceId, 'mic-1')
  assert.equal(explicit.loopback, false)
  assert.equal(explicit.explicit, true)

  assert.equal(resolveCaptureRequest({ capture: 'microphone', devices: [] }).kind, 'microphone')
})

test('system playback constraints disable voice processing and pin the device', async () => {
  assert.deepEqual(systemPlaybackConstraints('bh-2'), {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      deviceId: { exact: 'bh-2' },
    },
  })
  let seen
  const stream = { getTracks: () => [] }
  const opened = await acquireSystemPlaybackStream({
    getUserMedia: async constraints => {
      seen = constraints
      return stream
    },
  }, 'bh-2')
  assert.equal(opened, stream)
  assert.equal(seen.audio.deviceId.exact, 'bh-2')
  assert.equal(seen.audio.echoCancellation, false)
  assert.equal(seen.audio.deviceId.ideal, undefined)
})
