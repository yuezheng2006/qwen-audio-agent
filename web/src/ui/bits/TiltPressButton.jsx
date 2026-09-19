import { useRef } from 'react'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { cx } from '../cx.js'
import './TiltPressButton.css'

gsap.registerPlugin(useGSAP)

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** React Bits TiltedCard + GSAP press, remapped onto Lingora tokens. */
export function TiltPressButton({
  className,
  children,
  disabled = false,
  maxTilt = 18,
  ...props
}) {
  const root = useRef(null)
  const shell = useRef(null)

  useGSAP((context, contextSafe) => {
    const button = root.current
    const face = shell.current
    if (!button || !face || prefersReducedMotion()) return undefined

    gsap.set(face, { transformPerspective: 880, transformOrigin: '50% 50%', transformStyle: 'preserve-3d' })
    const rotateXTo = gsap.quickTo(face, 'rotationX', { duration: 0.26, ease: 'power3.out' })
    const rotateYTo = gsap.quickTo(face, 'rotationY', { duration: 0.26, ease: 'power3.out' })

    const tilt = contextSafe(event => {
      if (button.disabled) return
      const rect = button.getBoundingClientRect()
      const px = (event.clientX - rect.left) / rect.width - 0.5
      const py = (event.clientY - rect.top) / rect.height - 0.5
      rotateXTo(gsap.utils.clamp(-maxTilt, maxTilt, -py * maxTilt * 2.2))
      rotateYTo(gsap.utils.clamp(-maxTilt, maxTilt, px * maxTilt * 2.2))
      face.style.setProperty('--glare-x', `${(px + 0.5) * 100}%`)
      face.style.setProperty('--glare-y', `${(py + 0.5) * 100}%`)
    })

    const reset = contextSafe(() => {
      rotateXTo(0)
      rotateYTo(0)
      gsap.to(face, { y: 0, z: 0, scale: 1, duration: 0.42, ease: 'power3.out', overwrite: 'auto' })
    })

    const press = contextSafe(() => {
      if (button.disabled) return
      gsap.to(face, { y: 8, z: -16, scale: 0.92, duration: 0.1, ease: 'power2.in', overwrite: 'auto' })
    })

    const release = contextSafe(() => {
      gsap.to(face, { y: 0, z: 0, scale: 1, duration: 0.4, ease: 'back.out(2.4)', overwrite: 'auto' })
    })

    button.addEventListener('pointermove', tilt)
    button.addEventListener('pointerleave', reset)
    button.addEventListener('pointerdown', press)
    button.addEventListener('pointerup', release)
    button.addEventListener('pointercancel', reset)

    return () => {
      button.removeEventListener('pointermove', tilt)
      button.removeEventListener('pointerleave', reset)
      button.removeEventListener('pointerdown', press)
      button.removeEventListener('pointerup', release)
      button.removeEventListener('pointercancel', reset)
    }
  }, { scope: root, dependencies: [disabled, maxTilt] })

  return (
    <button
      ref={root}
      type="button"
      disabled={disabled}
      className={cx('tilt-press', className)}
      {...props}
    >
      <span className="tilt-press-base" aria-hidden="true" />
      <span ref={shell} className="tilt-press-shell">
        <span className="tilt-press-glare" aria-hidden="true" />
        <span className="tilt-press-icon">{children}</span>
      </span>
    </button>
  )
}
