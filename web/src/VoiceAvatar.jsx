import { useEffect, useState } from 'react'
import { showVoiceAvatar, voiceAvatarMark, voiceAvatarTone, voiceIdentityText } from './voice-preview-player.js'
import { voicePortraitFocus, voicePortraitUrl } from './voice-avatar-portraits.js'

export { showVoiceAvatar, voiceAvatarMark, voiceIdentityText }

export default function VoiceAvatar({ name, className = 'voice-avatar', children }) {
  const { label, len } = voiceAvatarMark(name)
  const portrait = voicePortraitUrl(name)
  const focus = voicePortraitFocus(name)
  const tone = voiceAvatarTone(name)
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [portrait])
  const showPhoto = Boolean(portrait) && !failed
  return (
    <div
      className={className}
      data-mark-len={len}
      data-portrait={showPhoto ? 'true' : undefined}
      style={{
        ...(focus ? { '--portrait-focus': focus } : {}),
        ...(!showPhoto ? { '--avatar-from': tone.from, '--avatar-to': tone.to } : {}),
      }}
    >
      {showPhoto ? (
        <img src={portrait} alt="" draggable="false" onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true">{label}</span>
      )}
      {children}
    </div>
  )
}
