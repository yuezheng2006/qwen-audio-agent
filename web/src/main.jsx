import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import StartupBoundary from './StartupBoundary.jsx'
import SupportApp from './SupportApp.jsx'
import { isSupportPath } from './support-workspace.js'
import { applyStoredAppearance } from './AppearanceSettings.jsx'
import './styles.css'
import './conversation-workspace.css'
import './conversation-header.css'
import './studio-workbench.css'
import './local-resources.css'
import './voice-gallery.css'
import './audio-ui/audio-ui.css'
import './ui/ui.css'
import './ui/layout.css'
import './ui-controls.css'

applyStoredAppearance()

if (new URLSearchParams(window.location.search).get('desktop') === 'orb') {
  document.documentElement.dataset.desktop = 'orb'
}

const root = isSupportPath() ? <SupportApp /> : <App />

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StartupBoundary>{root}</StartupBoundary>
  </StrictMode>,
)
