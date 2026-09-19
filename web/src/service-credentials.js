import {
  SERVICE_CREDENTIALS,
  SERVICE_CREDENTIAL_KEYS,
  serviceCredentialFlags,
} from '../../shared/service-credentials.mjs'
import { apiUrl } from './app-paths.js'

export { SERVICE_CREDENTIALS, SERVICE_CREDENTIAL_KEYS }

export const BROWSER_CREDENTIALS_KEY = 'lingora.browser.credentials'

function storage() {
  try {
    return globalThis.localStorage
  } catch {
    return null
  }
}

function parseRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return Object.fromEntries(
    SERVICE_CREDENTIAL_KEYS
      .filter(key => typeof raw[key] === 'string' && raw[key].trim())
      .map(key => [key, raw[key].trim()]),
  )
}

export function readBrowserCredentials() {
  const store = storage()
  if (!store) return {}
  try {
    return parseRecord(JSON.parse(store.getItem(BROWSER_CREDENTIALS_KEY) || '{}'))
  } catch {
    return {}
  }
}

export function browserServiceFlags(credentials = readBrowserCredentials()) {
  return serviceCredentialFlags(credentials)
}

export function writeBrowserCredentials(input) {
  const store = storage()
  const current = readBrowserCredentials()
  const next = { ...current }
  for (const key of SERVICE_CREDENTIAL_KEYS) {
    if (typeof input?.[key] !== 'string') continue
    const value = input[key].trim()
    if (value) next[key] = value
  }
  if (store) store.setItem(BROWSER_CREDENTIALS_KEY, JSON.stringify(next))
  return browserServiceFlags(next)
}

export function mergeServiceFlags(...groups) {
  const merged = serviceCredentialFlags()
  for (const group of groups) {
    if (!group) continue
    for (const key of SERVICE_CREDENTIAL_KEYS) {
      if (group[key]) merged[key] = true
    }
  }
  return merged
}

export async function loadServiceFlags() {
  const local = browserServiceFlags()
  try {
    const response = await fetch(apiUrl('environment/services'), { cache: 'no-store' })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) return local
    return mergeServiceFlags(local, payload.services)
  } catch {
    return local
  }
}

export async function saveServiceCredentials(draft) {
  const local = writeBrowserCredentials(draft)
  const body = Object.fromEntries(
    Object.entries(draft || {}).filter(([, value]) => typeof value === 'string' && value.trim()),
  )
  if (!Object.keys(body).length) return { services: local, saved: false, gateway: false }
  try {
    const response = await fetch(apiUrl('environment/services'), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        services: local,
        saved: true,
        gateway: false,
        gatewayError: payload.error || '网关未能保存密钥',
      }
    }
    return {
      services: mergeServiceFlags(local, payload.services),
      saved: payload.saved !== false,
      gateway: true,
    }
  } catch (reason) {
    return {
      services: local,
      saved: true,
      gateway: false,
      gatewayError: reason?.message || '网关未能保存密钥',
    }
  }
}
