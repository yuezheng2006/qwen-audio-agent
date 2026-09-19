import { useEffect, useState } from 'react'
import VoiceAvatar, { showVoiceAvatar } from './VoiceAvatar.jsx'
import { sampleRms } from './audio-ui/visualizer.js'
import { speakerTalkVars } from './conversation-speaker.js'

export default function ConversationSpeaker({ name, active = false, readSamples }) {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    if (!active) {
      setLevel(0)
      return undefined
    }
    const tick = () => setLevel(sampleRms(readSamples?.('output')))
    tick()
    const timer = setInterval(tick, 48)
    return () => clearInterval(timer)
  }, [active, readSamples])
  if (!showVoiceAvatar(name) && !active) return null
  return (
    <div
      className="conversation-speaker"
      data-talking={active && level > 0.05 ? 'true' : 'idle'}
      style={speakerTalkVars(level)}
      aria-hidden="true"
    >
      <i className="conversation-speaker-ring" />
      <VoiceAvatar name={name} className="voice-avatar conversation-speaker-face" />
      <span className="conversation-speaker-voice">
        <i /><i /><i />
      </span>
    </div>
  )
}
