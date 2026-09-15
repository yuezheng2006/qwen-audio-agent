import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { cx } from './cx.js'

export const DropdownMenuRoot = DropdownMenu.Root
export const DropdownMenuTrigger = DropdownMenu.Trigger
export const DropdownMenuPortal = DropdownMenu.Portal
export const DropdownMenuGroup = DropdownMenu.Group
export const DropdownMenuLabel = DropdownMenu.Label
export const DropdownMenuSeparator = DropdownMenu.Separator

export function DropdownMenuContent({ className, sideOffset = 6, ...props }) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content className={cx('ui-menu', className)} sideOffset={sideOffset} {...props} />
    </DropdownMenu.Portal>
  )
}

export function DropdownMenuItem({ className, ...props }) {
  return <DropdownMenu.Item className={cx('ui-menu-item', className)} {...props} />
}
