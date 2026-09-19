import { useEffect, useState } from 'react'
import {
  capHistoryRecords,
  loadSynthesisHistory,
  mergeHistoryRecords,
  saveSynthesisHistory,
} from './synthesis-history.js'

let cache = []
let ready = false
let loadPromise = null
const listeners = new Set()

function emit() {
  for (const listener of listeners) listener(cache)
}

export function useSynthesisHistory() {
  const [history, setHistoryState] = useState(() => cache)
  const [historyReady, setHistoryReady] = useState(ready)

  useEffect(() => {
    const onChange = next => {
      setHistoryState(next)
      setHistoryReady(ready)
    }
    listeners.add(onChange)
    onChange(cache)
    if (!loadPromise) {
      loadPromise = loadSynthesisHistory().then(result => {
        const stored = Array.isArray(result) ? result : (result?.items || [])
        cache = mergeHistoryRecords(cache, stored)
        ready = true
        emit()
        if (cache.length) void saveSynthesisHistory(cache)
        return cache
      })
    }
    void loadPromise.then(() => setHistoryReady(true))
    return () => { listeners.delete(onChange) }
  }, [])

  const setHistory = updater => {
    const next = typeof updater === 'function' ? updater(cache) : updater
    cache = capHistoryRecords(next)
    emit()
    if (ready) void saveSynthesisHistory(cache)
  }

  return { history, setHistory, historyReady }
}
