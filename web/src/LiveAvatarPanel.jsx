import { useEffect, useRef, useState } from 'react'
import { connectAvatarRoom } from './realtime/avatar-room.js'
import './live-avatar.css'

export default function LiveAvatarPanel({ avatar, muted, onReady, onStop }) {
  const video = useRef(null)
  const audio = useRef(null)
  const connection = useRef(null)
  const [blocked, setBlocked] = useState(false)
  const { sessionId, room } = avatar
  const url = room?.url
  const token = room?.token
  useEffect(() => {
    if (!url || !token || !sessionId) return undefined
    setBlocked(false)
    const joined = connectAvatarRoom({
      url, token,
      video: video.current,
      audio: audio.current,
      onReady: () => onReady(sessionId),
      onError: () => onStop('playback_unavailable'),
      onBlocked: setBlocked,
    })
    connection.current = joined
    return () => {
      joined.disconnect()
      if (connection.current === joined) connection.current = null
    }
  }, [url, token, sessionId, onReady, onStop])
  if (!url || !token) return null
  return <div className="live-avatar-stage" aria-label="数字人对话">
    <video ref={video} autoPlay playsInline muted aria-label="数字人视频" />
    <audio ref={audio} autoPlay muted={muted} />
    {blocked && <button type="button" className="live-avatar-unblock" onClick={() => connection.current?.startAudio()}>
      点击播放数字人
    </button>}
  </div>
}
