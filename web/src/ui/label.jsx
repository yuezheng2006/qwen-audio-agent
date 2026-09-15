import * as LabelPrimitive from '@radix-ui/react-label'
import { cx } from './cx.js'

export function Label({ className, ...props }) {
  return <LabelPrimitive.Root className={cx('ui-label', className)} {...props} />
}
