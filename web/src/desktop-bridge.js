import { WEB_APP_VERSION } from './app-version.js'
import { friendlyUpdateError, initialUpdateState } from './update-status.js'

export function isNativeClient() {
  return Boolean(globalThis.__TAURI_INTERNALS__)
}

export function isLocalClientSurface() {
  if (isNativeClient()) return true
  const host = globalThis.location?.hostname
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]'
}

const DEFAULT_NATIVE_GATEWAY_ORIGIN = 'http://127.0.0.1:3101'

export function nativeGatewayOrigin() {
  if (!isNativeClient()) return ''
  if (globalThis.__LINGORA_GATEWAY_ORIGIN__) return globalThis.__LINGORA_GATEWAY_ORIGIN__
  // Native development windows load through Vite. Keep HTTP, media and WS
  // on that origin so its /api proxy preserves the Gateway origin policy.
  const page = globalThis.location
  if (['http:', 'https:'].includes(page?.protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(page?.hostname)) return page.origin
  return DEFAULT_NATIVE_GATEWAY_ORIGIN
}

export function installNativeGatewayTransport() {
  if (!isNativeClient() || globalThis.__LINGORA_FETCH_INSTALLED__) return
  const nativeFetch = globalThis.fetch.bind(globalThis)
  globalThis.__LINGORA_GATEWAY_ORIGIN__ = nativeGatewayOrigin()
  globalThis.fetch = (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input?.url
    if (
      typeof rawUrl !== 'string'
      || /^(?:https?:|wss?:|data:|blob:)/i.test(rawUrl)
      || !/^(?:\/)?api(?:\/|$)/.test(rawUrl)
    ) {
      return nativeFetch(input, init)
    }
    const target = new URL(
      rawUrl.replace(/^\/+/, '/'),
      globalThis.__LINGORA_GATEWAY_ORIGIN__ + '/',
    )
    if (typeof input === 'string') return nativeFetch(target.href, init)
    return nativeFetch(new Request(target.href, input), init)
  }
  globalThis.__LINGORA_FETCH_INSTALLED__ = true
}

export async function readNativeClientInfo() {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('client_info')
}

export async function readNativeGatewayHealth(baseUrl) {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('gateway_health', { base_url: baseUrl })
}

export async function startNativeGateway() {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('gateway_start')
}

export async function stopNativeGateway() {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('gateway_stop')
}

export async function readNativeEnvironment() {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('environment_status')
}

export async function configureNativeServices(settings) {
  if (!isNativeClient()) throw new Error('请在桌面客户端中配置服务。')
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('configure_services', { settings })
}

export async function synthesizeNativeSpeech(text) {
  const { invoke } = await import('@tauri-apps/api/core')
  const bytes = await invoke('local_synthesize', { text })
  return new Blob([new Uint8Array(bytes)], { type: 'audio/wav' })
}

function asUpdateStatus(payload, fallbackVersion = WEB_APP_VERSION) {
  if (!payload || typeof payload !== 'object') {
    return initialUpdateState(fallbackVersion)
  }
  return {
    ...initialUpdateState(payload.currentVersion || fallbackVersion),
    ...payload,
  }
}

export async function readNativeUpdateStatus() {
  if (!isNativeClient()) return initialUpdateState(WEB_APP_VERSION)
  const { invoke } = await import('@tauri-apps/api/core')
  try {
    const info = await invoke('client_info')
    const version = info?.version || WEB_APP_VERSION
    const status = await invoke('updater_status')
    return asUpdateStatus(status, version)
  } catch (error) {
    return { ...initialUpdateState(WEB_APP_VERSION), phase: 'error', message: friendlyUpdateError(error) }
  }
}

export async function checkNativeUpdate() {
  if (!isNativeClient()) {
    return {
      ...initialUpdateState(WEB_APP_VERSION),
      phase: 'error',
      message: '网页版请使用桌面客户端检查更新',
    }
  }
  const { invoke } = await import('@tauri-apps/api/core')
  try {
    return asUpdateStatus(await invoke('updater_check'))
  } catch (error) {
    return {
      ...initialUpdateState(WEB_APP_VERSION),
      phase: 'error',
      message: friendlyUpdateError(error),
    }
  }
}

export async function installNativeUpdate() {
  if (!isNativeClient()) throw new Error('网页版不能安装桌面更新')
  const { invoke } = await import('@tauri-apps/api/core')
  return asUpdateStatus(await invoke('updater_install'))
}

export async function chooseLocalResource(kind) {
  if (!isNativeClient()) return null
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke('choose_local_resource', { kind })
}
