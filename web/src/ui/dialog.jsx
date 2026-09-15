import * as Dialog from '@radix-ui/react-dialog'
import { cx } from './cx.js'

export const DialogRoot = Dialog.Root
export const DialogPortal = Dialog.Portal
export const DialogTrigger = Dialog.Trigger
export const DialogClose = Dialog.Close
export const DialogTitle = Dialog.Title
export const DialogDescription = Dialog.Description

export function DialogOverlay({ className, ...props }) {
  return <Dialog.Overlay className={cx('ui-overlay', className)} {...props} />
}

export function DialogContent({ className, ...props }) {
  return <Dialog.Content className={cx('ui-dialog', className)} {...props} />
}
