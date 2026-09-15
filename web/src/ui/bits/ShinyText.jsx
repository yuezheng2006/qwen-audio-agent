import { cx } from '../cx.js'
import './ShinyText.css'

/** React Bits ShinyText (CSS animation variant), colors from design tokens. */
export function ShinyText({ text, disabled = false, speed = 4, className = '' }) {
  return (
    <span
      className={cx('shiny-text', disabled && 'disabled', className)}
      style={{ animationDuration: `${speed}s` }}
    >
      {text}
    </span>
  )
}
