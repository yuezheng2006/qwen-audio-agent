import { cx } from './cx.js'
import { Icon } from './icons.jsx'

export function EmptyState({
  icon = 'sparkle',
  title,
  description,
  actions,
  mark,
  className,
}) {
  return (
    <section className={cx('ui-empty', className)} role="status">
      <div className={mark ? 'ui-empty-art' : 'ui-empty-mark'} aria-hidden="true">
        {mark || <Icon name={icon} size={22} />}
      </div>
      {(title || description) && (
        <div className="ui-empty-copy">
          {title ? <h3>{title}</h3> : null}
          {description ? <p>{description}</p> : null}
        </div>
      )}
      {actions ? <div className="ui-empty-actions">{actions}</div> : null}
    </section>
  )
}
