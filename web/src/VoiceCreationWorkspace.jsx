import { useState } from 'react'
import { isLocalClientSurface } from './desktop-bridge.js'
import LocalModelPanel from './LocalModelPanel.jsx'

export default function VoiceCreationWorkspace({ purpose, open, onOpenModels, children }) {
  const [local, setLocal] = useState(() => isLocalClientSurface())
  if (!open) return null
  return <div className="voice-creation-workspace">
    <div className="voice-creation-location" role="group" aria-label="声音生成位置">
      <button type="button" aria-pressed={!local} onClick={() => setLocal(false)}>云端服务</button>
      <button type="button" aria-pressed={local} onClick={() => setLocal(true)}>本机模型</button>
    </div>
    {local ? <LocalModelPanel purpose={purpose} onOpenModels={onOpenModels} /> : children}
  </div>
}
