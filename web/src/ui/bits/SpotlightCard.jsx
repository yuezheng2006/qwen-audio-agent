import { useRef } from 'react'
import { cx } from '../cx.js'
import './SpotlightCard.css'

/** React Bits SpotlightCard (JS + CSS), remapped onto Lingora tokens. */
export function SpotlightCard({
  as: Comp = 'div',
  children,
  className = '',
  spotlightColor = 'color-mix(in srgb, var(--color-accent) 26%, transparent)',
  onMouseMove,
  ...props
}) {
  const ref = useRef(null)

  const handleMouseMove = event => {
    const node = ref.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    node.style.setProperty('--mouse-x', `${event.clientX - rect.left}px`)
    node.style.setProperty('--mouse-y', `${event.clientY - rect.top}px`)
    node.style.setProperty('--spotlight-color', spotlightColor)
    onMouseMove?.(event)
  }

  return (
    <Comp ref={ref} className={cx('card-spotlight', className)} onMouseMove={handleMouseMove} {...props}>
      {children}
    </Comp>
  )
}
