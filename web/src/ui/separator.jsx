import * as Separator from '@radix-ui/react-separator'
import { cx } from './cx.js'

export function Divider({ className, decorative = true, orientation = 'horizontal', ...props }) {
  return <Separator.Root className={cx('ui-separator', className)} decorative={decorative} orientation={orientation} {...props} />
}
