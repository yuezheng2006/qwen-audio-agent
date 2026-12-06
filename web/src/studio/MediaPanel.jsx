import { ToggleGroupItem, ToggleGroupRoot } from '../ui/index.js'
import TranscriptionPanel from '../TranscriptionPanel.jsx'
import MediaWorkspacePanel from '../MediaWorkspacePanel.jsx'
import SeedAudioPanel from '../SeedAudioPanel.jsx'
import './media-panel.css'

const FORMS = [
  ['transcribe', '字幕'],
  ['dub', '配音'],
  ['seed-audio', 'Seed Audio 评测'],
]

export default function MediaPanel({
  open,
  form,
  onFormChange,
  needsCloudSetup,
  onOpenSettings,
  initialTranscriptionScene = 'transcribe',
}) {
  return (
    <div className="media-panel">
      <header className="media-hero">
        <h2 className="ui-sr-only">转录</h2>
        <p className="ui-sr-only">导入音视频，生成字幕或按时间轴配音</p>
        <ToggleGroupRoot
          className="media-form-toggle"
          type="single"
          value={form}
          onValueChange={value => {
            if (value) onFormChange?.(value)
          }}
          aria-label="处理方式"
        >
          {FORMS.map(([value, label]) => (
            <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>
          ))}
        </ToggleGroupRoot>
      </header>
      <div className="media-stage">
        <div hidden={form !== 'transcribe'}>
          <TranscriptionPanel open={open && form === 'transcribe'} onOpenSettings={onOpenSettings} initialScene={initialTranscriptionScene} />
        </div>
        <div hidden={form !== 'dub'}>
          {needsCloudSetup ? (
            <div className="studio-setup-note" role="status">
              <p>本地录音、裁剪和系统朗读已可使用。当前页面的云端能力请到设置开通对应服务。</p>
              <button type="button" className="voice-text-btn" onClick={onOpenSettings}>前往设置开通服务 →</button>
            </div>
          ) : (
            <MediaWorkspacePanel open={open && form === 'dub'} />
          )}
        </div>
        <div hidden={form !== 'seed-audio'}>
          <SeedAudioPanel open={open && form === 'seed-audio'} />
        </div>
      </div>
    </div>
  )
}
