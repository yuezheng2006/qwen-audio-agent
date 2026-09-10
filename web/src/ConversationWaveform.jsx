import BarVisualizer from './audio-ui/BarVisualizer.jsx'

export default function ConversationWaveform({
  channel = 'input',
  active = false,
  processing = false,
  readSamples,
}) {
  return (
    <BarVisualizer
      channel={channel}
      active={active}
      processing={processing}
      readSamples={readSamples}
    />
  )
}
