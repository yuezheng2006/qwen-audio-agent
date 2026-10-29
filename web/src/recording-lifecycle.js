// Detach callbacks before stopping: a cancelled recorder must not publish a sample.
export function releaseRecording(recorder, stream) {
  if (recorder) {
    recorder.onstop = null
    recorder.ondataavailable = null
    recorder.onerror = null
  }
  let stopError
  try {
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  } catch (error) {
    stopError = error
  } finally {
    stream?.getTracks().forEach(track => track.stop())
  }
  return stopError
}
