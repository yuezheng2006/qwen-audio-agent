/**
 * Root-absolute API path in the browser. Electron's renderer server mounts
 * the page below a per-instance token prefix, so desktop requests must keep
 * that prefix or the protected Gateway proxy returns 404.
 */
export function apiUrl(path = '') {
  const suffix = String(path || '').replace(/^\/+/, '').replace(/^api\//, '')
  let prefix = ''
  try {
    const location = globalThis.location
    const desktop = new URLSearchParams(location?.search || '').get('desktop')
    const match = desktop && location?.pathname?.match(/^\/([^/]+)\/?$/)
    if (match) prefix = `/${match[1]}`
  } catch {
    // Non-browser callers keep the normal root-relative API path.
  }
  return `${prefix}/api/${suffix}`
}

export function realtimeSocketUrl(
  sessionId,
  location = globalThis.location,
  extras = {},
) {
  const protocol = location?.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = location?.host || '127.0.0.1'
  const params = new URLSearchParams()
  params.set('sessionId', sessionId || '')
  const workspace = String(extras?.workspace || '').trim()
  if (workspace) params.set('workspace', workspace)
  return `${protocol}//${host}${apiUrl('realtime')}?${params}`
}

export function liveTranslateSocketUrl(location = globalThis.location) {
  const protocol = location?.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = location?.host || '127.0.0.1'
  return `${protocol}//${host}${apiUrl('translate')}`
}

export function resolvePageUrl(href, pageUrl) {
  return new URL(String(href || ''), pageUrl).href
}

export function pageAssetUrls(html, pageUrl) {
  const hrefs = []
  const source = String(html || '')
  for (const match of source.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const href = match[1]
    // Only bundled assets participate in deep-route boot checks. Runtime
    // helpers such as /startup.js are served from the site root and are not
    // rewritten by Vite, so treating every .js URL as a bundle produces a
    // false failure for /support.
    if (href.startsWith('/assets/') || href.startsWith('./assets/')) {
      hrefs.push(resolvePageUrl(href, pageUrl))
    }
  }
  return [...new Set(hrefs)]
}
