import { ToggleGroupItem, ToggleGroupRoot } from '../ui/index.js'
import StudioWorkbench from './StudioWorkbench.jsx'
import StoryEditor from './StoryEditor.jsx'
import ReadingPanel from '../ReadingPanel.jsx'
import CapabilityAtoms from '../CapabilityAtoms.jsx'
import './podcast-panel.css'

const FORMS = [
  ['solo', '单人'],
  ['show', '播客'],
  ['book', '有声书'],
]

export default function PodcastPanel({
  open,
  form,
  onFormChange,
  demoDraft,
  nativeEnvironment,
  preferredProfile,
  runtime,
  nativeGatewayReady,
  onOpenGallery,
  onOpenClone,
  onOpenModels,
}) {
  return (
    <div className="podcast-panel">
      <header className="podcast-hero">
        <h2 className="ui-sr-only">播客</h2>
        <p className="ui-sr-only">输入话题，选人，生成一期节目</p>
        <ToggleGroupRoot
          className="podcast-form-toggle"
          type="single"
          value={form}
          onValueChange={value => {
            if (value) onFormChange?.(value)
          }}
          aria-label="创作形式"
        >
          {FORMS.map(([value, label]) => (
            <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>
          ))}
        </ToggleGroupRoot>
      </header>
      <CapabilityAtoms feature="podcast" />
      <div className="podcast-stage">
        <div hidden={form !== 'solo'}>
          <StudioWorkbench
            demoDraft={demoDraft}
            open={open && form === 'solo'}
            nativeEnvironment={nativeEnvironment}
            preferredProfile={preferredProfile}
            runtime={runtime}
            nativeGatewayReady={nativeGatewayReady}
            onOpenGallery={onOpenGallery}
            onOpenClone={onOpenClone}
            onOpenModels={onOpenModels}
          />
        </div>
        <div hidden={form !== 'show'}>
          <StoryEditor open={open && form === 'show'} onOpenGallery={onOpenGallery} />
        </div>
        <div hidden={form !== 'book'}>
          <ReadingPanel
            open={open && form === 'book'}
            embedded
            nativeEnvironment={nativeEnvironment}
            onOpenGallery={onOpenGallery}
          />
        </div>
      </div>
    </div>
  )
}
