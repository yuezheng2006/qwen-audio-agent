import { systemPlaybackConstraints } from '../../shared/system-playback.mjs'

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

export function acquireAudioInputStream(mediaDevices, constraints, { signal, timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('录音已取消。', 'AbortError'))
      return
    }
    let settled = false
    let timer
    const finish = (error, stream) => {
      if (settled) {
        stream?.getTracks().forEach(track => track.stop())
        return
      }
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve(stream)
    }
    const cancel = () => finish(new DOMException('录音已取消。', 'AbortError'))
    signal?.addEventListener('abort', cancel, { once: true })
    timer = setTimeout(() => finish(new DOMException('麦克风响应超时，请检查设备连接与录音权限后重试。', 'TimeoutError')), timeoutMs)
    // getUserMedia itself cannot be aborted. Release any stream arriving after cancellation.
    Promise.resolve().then(() => {
      if (settled) return null
      return mediaDevices.getUserMedia(constraints)
    }).then(stream => { if (stream) finish(null, stream) }, error => finish(error))
  })
}

export function acquireMicrophoneStream(mediaDevices, extra = {}, options) {
  return acquireAudioInputStream(mediaDevices, microphoneAudioConstraints(extra), options)
}

export function acquireSystemPlaybackStream(mediaDevices, deviceId, options) {
  return acquireAudioInputStream(mediaDevices, systemPlaybackConstraints(deviceId), options)
}
