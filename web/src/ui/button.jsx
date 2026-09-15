import { cx } from './cx.js'

const VARIANTS = {
  default: 'ui-button',
  primary: 'ui-button ui-button--primary',
  danger: 'ui-button ui-button--danger',
  icon: 'ui-button ui-button--icon',
  quiet: 'ui-button ui-button--sm',
}

export function Button({ variant = 'default', size, className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cx(
        VARIANTS[variant] || VARIANTS.default,
        size === 'sm' && 'ui-button--sm',
        className,
      )}
      {...props}
    />
  )
}
