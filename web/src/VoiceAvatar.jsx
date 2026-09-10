import { showVoiceAvatar, voiceAvatarMark, voiceIdentityText } from './voice-preview-player.js'

export { showVoiceAvatar, voiceAvatarMark, voiceIdentityText }

export default function VoiceAvatar({ name, className = 'voice-avatar', children }) {
  const { label, len } = voiceAvatarMark(name)
  return (
    <div className={className} data-mark-len={len}>
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  )
}
