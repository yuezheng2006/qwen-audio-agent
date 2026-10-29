import { BorderBeam } from 'border-beam'
import { ThinkingOrb } from 'thinking-orbs'

/**
 * Small adapter around Libraries.dev primitives.
 * Keeping the imports here means product surfaces share one tuned vocabulary
 * and we can adjust the library treatment without touching feature markup.
 */
export function BeamCard({ children, className = '', active = true, ...props }) {
  return (
    <BorderBeam
      className={`libraries-beam-card ${className}`.trim()}
      size="pulse-inner"
      colorVariant="candy"
      theme="dark"
      strength={0.52}
      duration={3.6}
      active={active}
      {...props}
    >
      {children}
    </BorderBeam>
  )
}

export function ThinkingState({ state = 'composing', size = 64, label = '正在准备声音' }) {
  return (
    <ThinkingOrb
      state={state}
      size={size}
      theme="dark"
      color="var(--color-accent)"
      aria-label={label}
    />
  )
}
