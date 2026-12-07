import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import KaraokeIntentLab from './components/KaraokeIntentLab.jsx'
import './karaoke-intent-lab.css'

createRoot(document.getElementById('root')).render(
  <StrictMode><KaraokeIntentLab /></StrictMode>,
)
