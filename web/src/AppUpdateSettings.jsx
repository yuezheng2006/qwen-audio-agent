import { useEffect, useState } from 'react'
import { WEB_APP_VERSION } from './app-version.js'
import { Icon } from './ui/icons.jsx'
import { checkNativeUpdate, installNativeUpdate, readNativeUpdateStatus } from './desktop-bridge.js'
import {
  friendlyUpdateError,
  initialUpdateState,
  updaterButtonState,
  updaterStatusText,
} from './update-status.js'

export default function AppUpdateSettings({ active }) {
  const [status, setStatus] = useState(() => initialUpdateState(WEB_APP_VERSION))
  useEffect(() => {
    if (!active) return undefined
    let cancelled = false
    readNativeUpdateStatus().then(next => {
      if (!cancelled) setStatus(next)
    })
    return () => {
      cancelled = true
    }
  }, [active])
  const button = updaterButtonState(status)
  const run = async () => {
    if (button.action === 'install') {
      try {
        setStatus(await installNativeUpdate())
      } catch (error) {
        setStatus(current => ({
          ...current,
          phase: 'error',
          message: friendlyUpdateError(error),
        }))
      }
      return
    }
    setStatus(current => ({ ...current, phase: 'checking', message: '' }))
    setStatus(await checkNativeUpdate())
  }
  return (
    <div className="settings-page">
      <section className="settings-card">
        <p role="status">{updaterStatusText(status) || WEB_APP_VERSION}</p>
        <div className="settings-actions">
          <button type="button" disabled={button.disabled} onClick={() => void run()}>
            <Icon name="refresh" size={16} /> {button.label}
          </button>
        </div>
      </section>
    </div>
  )
}
