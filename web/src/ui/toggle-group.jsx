import * as ToggleGroup from '@radix-ui/react-toggle-group'
import { cx } from './cx.js'

export function ToggleGroupRoot({ className, ...props }) {
  return <ToggleGroup.Root className={cx('ui-toggle-group', className)} {...props} />
}

export function ToggleGroupItem({ className, ...props }) {
  return <ToggleGroup.Item className={cx('ui-toggle-item', className)} {...props} />
}
