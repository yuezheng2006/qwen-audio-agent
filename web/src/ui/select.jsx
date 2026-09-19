import { cx } from './cx.js'
import { Icon } from './icons.jsx'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from './dropdown-menu.jsx'

export function Select({
  value,
  onValueChange,
  options,
  disabled = false,
  placeholder = '请选择',
  'aria-label': ariaLabel,
  className,
}) {
  const selected = options.find(item => String(item.value) === String(value))
  const label = selected?.label || placeholder

  return (
    <div className={cx('ui-select', className)}>
      <select
        hidden
        aria-label={ariaLabel}
        disabled={disabled}
        value={value}
        onChange={event => onValueChange(event.target.value)}
      >
        {options.some(item => item.value === '') ? null : <option value="">{placeholder}</option>}
        {options.map(item => (
          <option key={String(item.value)} value={item.value} disabled={item.disabled}>
            {item.label}
          </option>
        ))}
      </select>
      <DropdownMenuRoot>
        <DropdownMenuTrigger className="ui-select-trigger" disabled={disabled} type="button">
          <span className="ui-select-value">{label}</span>
          {selected?.hint ? (
            <span className="ui-status" data-tone={selected.tone || 'neutral'}>{selected.hint}</span>
          ) : null}
          <Icon name="caretDown" className="ui-select-chevron" size={16} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="ui-select-menu"
          style={{ minWidth: 'var(--radix-dropdown-menu-trigger-width)' }}
        >
          {options.map(item => {
            const active = String(item.value) === String(value)
            return (
              <DropdownMenuItem
                key={String(item.value)}
                disabled={item.disabled}
                data-selected={active ? 'true' : undefined}
                onSelect={() => onValueChange(item.value)}
              >
                <Icon name="check" className="ui-select-check" size={14} aria-hidden="true" data-active={active ? 'true' : 'false'} />
                <span className="ui-select-item-label">{item.label}</span>
                {item.hint ? (
                  <span className="ui-status" data-tone={item.tone || 'neutral'}>{item.hint}</span>
                ) : null}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenuRoot>
    </div>
  )
}
