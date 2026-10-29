import { useCallback, useEffect, useRef, useState } from 'react'
import { isNativeClient, readNativeEnvironment } from './desktop-bridge.js'

export const ONBOARDING_KEY = 'lingora.onboarding.v1'

function needsOnboarding() {
  try { return !['completed', 'skipped'].includes(JSON.parse(localStorage.getItem(ONBOARDING_KEY) || 'null')?.status) } catch { return true }
}

export default function useOnboarding({ enabled = true, onEnvironmentChange }) {
  const [open, setOpen] = useState(() => enabled && isNativeClient() && needsOnboarding())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(0)
  const refresh = useCallback(async () => {
    if (!isNativeClient()) { setError('浏览器无法检查这台电脑的运行环境，请在桌面客户端中重新检查。'); return }
    const request = ++revision.current
    setLoading(true)
    setError('')
    let timer
    try {
      const environment = await Promise.race([
        readNativeEnvironment(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('检查超时，请重试；也可以先进入工作室。')), 10000) }),
      ])
      if (revision.current === request) {
        if (!environment || typeof environment !== 'object') throw new Error('未取得环境信息，请重新检查。')
        onEnvironmentChange(environment)
      }
    } catch (reason) {
      if (revision.current === request) setError(reason?.message || '环境检查失败，请重试；也可以先进入工作室。')
    } finally {
      clearTimeout(timer)
      if (revision.current === request) setLoading(false)
    }
  }, [onEnvironmentChange])
  useEffect(() => {
    if (!open) return undefined
    void refresh()
    return () => { revision.current += 1 }
  }, [open, refresh])
  const dismiss = useCallback((status = 'skipped') => {
    try { localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ status, version: 1, updatedAt: Date.now() })) } catch { /* Still allow entry when storage is unavailable. */ }
    revision.current += 1
    setLoading(false)
    setOpen(false)
  }, [])
  return { open, loading, error, refresh, show: () => setOpen(true), close: () => dismiss('skipped'), complete: () => dismiss('completed') }
}
