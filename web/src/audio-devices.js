export const AUDIO_INPUT_KEY = 'lingora.audioInputId'
export const AUDIO_OUTPUT_KEY = 'lingora.audioOutputId'

export function storedAudioInputId() {
  try {
    return String(globalThis.localStorage?.getItem(AUDIO_INPUT_KEY) || '')
  } catch {
    return ''
  }
}

export function storedAudioOutputId() {
  try {
    return String(globalThis.localStorage?.getItem(AUDIO_OUTPUT_KEY) || '')
  } catch {
    return ''
  }
}

export function persistAudioDevice(kind, deviceId) {
  const key = kind === 'output' ? AUDIO_OUTPUT_KEY : AUDIO_INPUT_KEY
  try {
    if (deviceId) globalThis.localStorage?.setItem(key, deviceId)
    else globalThis.localStorage?.removeItem(key)
  } catch {
    // privacy modes may block storage
  }
}

export function microphoneAudioConstraints(extra = {}) {
  const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...extra }
  const id = storedAudioInputId()
  if (id) base.deviceId = { ideal: id }
  return { audio: base }
}

export async function acquireMicrophoneStream(mediaDevices, extra = {}) {
  return mediaDevices.getUserMedia(microphoneAudioConstraints(extra))
}
