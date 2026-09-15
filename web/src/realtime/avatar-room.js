// The browser only subscribes to avatar media. Microphone capture continues
// through the existing Gateway connection and is never published to LiveKit.
export function connectAvatarRoom({ url, token, video, audio, onReady, onError, onBlocked,
  loadSdk = () => import('livekit-client'), timeoutMs = 18_000 }) {
  let room
  let disposed = false
  let connected = false
  let announced = false
  const tracks = new Set()
  const kinds = new Set()
  const disconnect = () => {
    disposed = true
    clearTimeout(timer)
    video.removeEventListener('loadeddata', maybeReady)
    room?.removeAllListeners()
    for (const track of tracks) track.detach()
    tracks.clear()
    video.srcObject = null
    audio.srcObject = null
    void room?.disconnect().catch(() => {})
  }
  const fail = () => {
    if (disposed) return
    disconnect()
    onError()
  }
  const maybeReady = () => {
    if (disposed || announced || !connected || !kinds.has('audio') || !kinds.has('video')
      || !room.canPlaybackAudio || video.readyState < 2) return
    announced = true
    clearTimeout(timer)
    onBlocked(false)
    onReady()
  }
  const startAudio = async () => {
    if (!room || disposed) return
    try { await room.startAudio() } catch { /* Show an explicit user gesture. */ }
    if (disposed) return
    onBlocked(!room.canPlaybackAudio)
    maybeReady()
  }
  const timer = setTimeout(fail, timeoutMs)
  video.addEventListener('loadeddata', maybeReady)
  const ready = (async () => {
    const { Room, RoomEvent, Track } = await loadSdk()
    if (disposed) return
    room = new Room({ adaptiveStream: true, dynacast: true })
    const attach = track => {
      if (disposed || tracks.has(track)) return
      if (track.kind === Track.Kind.Video) track.attach(video)
      else if (track.kind === Track.Kind.Audio) track.attach(audio)
      else return
      tracks.add(track)
      kinds.add(track.kind)
      maybeReady()
    }
    room.on(RoomEvent.TrackSubscribed, attach)
    room.on(RoomEvent.TrackUnsubscribed, fail)
    room.on(RoomEvent.Disconnected, fail)
    // Resume requires a fresh session handshake. Fall back instead of silently
    // consuming audio while the user's browser has lost the remote track.
    room.on(RoomEvent.Reconnecting, fail)
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      if (announced && !room.canPlaybackAudio) fail()
      else maybeReady()
    })
    await room.connect(url, token)
    if (disposed) { await room.disconnect(); return }
    connected = true
    room.remoteParticipants.forEach(participant => {
      participant.trackPublications.forEach(publication => {
        if (publication.track) attach(publication.track)
      })
    })
    await startAudio()
  })().catch(fail)
  return { ready, disconnect, startAudio }
}
