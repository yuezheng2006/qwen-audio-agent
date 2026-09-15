import * as ScrollArea from '@radix-ui/react-scroll-area'
import { cx } from './cx.js'

export function ScrollAreaRoot({ className, children, ...props }) {
  return (
    <ScrollArea.Root className={cx('ui-scroll-area', className)} {...props}>
      <ScrollArea.Viewport className="ui-scroll-area-viewport">
        {children}
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar className="ui-scroll-area-bar" orientation="vertical">
        <ScrollArea.Thumb className="ui-scroll-area-thumb" />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  )
}
