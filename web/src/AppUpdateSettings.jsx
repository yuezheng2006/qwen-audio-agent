import { useEffect, useState } from 'react'
import { WEB_APP_VERSION } from './app-version.js'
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
        <h2>应用更新</h2>
        <p>当前版本由桌面壳报告。网页预览不能安装桌面包，检查结果会如实说明通道状态。</p>
        <p role="status">{updaterStatusText(status) || WEB_APP_VERSION}</p>
        <div className="settings-actions">
          <button type="button" disabled={button.disabled} onClick={() => void run()}>
            {button.label}
          </button>
        </div>
      </section>
    </div>
  )
}
