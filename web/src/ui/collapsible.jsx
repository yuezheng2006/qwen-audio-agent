import * as Collapsible from '@radix-ui/react-collapsible'
import { cx } from './cx.js'

export const CollapsibleRoot = Collapsible.Root
export const CollapsibleTrigger = Collapsible.Trigger

export function CollapsibleContent({ className, ...props }) {
  return <Collapsible.Content className={cx('ui-collapsible-content', className)} {...props} />
}
