import * as Popover from '@radix-ui/react-popover'
import { cx } from './cx.js'

export const PopoverRoot = Popover.Root
export const PopoverTrigger = Popover.Trigger
export const PopoverAnchor = Popover.Anchor
export const PopoverClose = Popover.Close

export function PopoverContent({ className, sideOffset = 8, ...props }) {
  return (
    <Popover.Portal>
      <Popover.Content className={cx('ui-popover', className)} sideOffset={sideOffset} {...props} />
    </Popover.Portal>
  )
}
