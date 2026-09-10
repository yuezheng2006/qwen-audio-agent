import test from 'node:test'
import assert from 'node:assert/strict'
import { nativeGatewayOrigin, installNativeGatewayTransport } from '../src/desktop-bridge.js'

test('native gateway transport preserves loopback development origin and packaged app gateway', async () => {
  const keys = ['location', 'fetch', '__TAURI_INTERNALS__', '__LINGORA_GATEWAY_ORIGIN__', '__LINGORA_FETCH_INSTALLED__']
  const descriptors = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  try {
    globalThis.__TAURI_INTERNALS__ = {}
    delete globalThis.__LINGORA_GATEWAY_ORIGIN__
    delete globalThis.__LINGORA_FETCH_INSTALLED__
    Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('http://127.0.0.1:5174/') })
    assert.equal(nativeGatewayOrigin(), 'http://127.0.0.1:5174')
    const requests = []
    globalThis.fetch = async input => { requests.push(input); return {} }
    installNativeGatewayTransport()
    await fetch('/api/local-resources')
    assert.equal(requests[0], 'http://127.0.0.1:5174/api/local-resources')
    delete globalThis.__LINGORA_GATEWAY_ORIGIN__
    Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('tauri://localhost/') })
    assert.equal(nativeGatewayOrigin(), 'http://127.0.0.1:3101')
    globalThis.__LINGORA_GATEWAY_ORIGIN__ = 'http://127.0.0.1:3201'
    assert.equal(nativeGatewayOrigin(), 'http://127.0.0.1:3201')
  } finally {
    for (const [key, descriptor] of descriptors) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] }
  }
})
