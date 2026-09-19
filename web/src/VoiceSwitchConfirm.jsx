import * as Dialog from '@radix-ui/react-dialog'
import { Button } from './ui/index.js'
import { voiceSwitchPrompt } from './header-voice-state.js'

export default function VoiceSwitchConfirm({
  open = false,
  from = '',
  to = '',
  busy = false,
  onCancel,
  onConfirm,
}) {
  const prompt = voiceSwitchPrompt({ from, to })
  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next && !busy) onCancel?.() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="conversation-voice-confirm-overlay" />
        <Dialog.Content
          className="conversation-voice-confirm"
          onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
          onPointerDownOutside={event => { if (busy) event.preventDefault() }}
          onInteractOutside={event => { if (busy) event.preventDefault() }}
        >
          <Dialog.Title>{prompt.title}</Dialog.Title>
          <Dialog.Description>{prompt.detail}</Dialog.Description>
          <div className="conversation-voice-confirm-actions">
            <Button disabled={busy} onClick={onCancel}>{prompt.cancel}</Button>
            <Button variant="primary" disabled={busy} onClick={onConfirm}>
              {busy ? '正在切换…' : prompt.confirm}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
