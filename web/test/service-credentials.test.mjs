import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BROWSER_CREDENTIALS_KEY,
  SERVICE_CREDENTIALS,
  SERVICE_CREDENTIAL_KEYS,
  browserServiceFlags,
  mergeServiceFlags,
  readBrowserCredentials,
  writeBrowserCredentials,
} from '../src/service-credentials.js'

function memoryStorage() {
  const data = new Map()
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null },
    setItem(key, value) { data.set(key, String(value)) },
    removeItem(key) { data.delete(key) },
  }
}

test('browser credentials store keys locally and never echo empty placeholders', () => {
  globalThis.localStorage = memoryStorage()
  assert.deepEqual(readBrowserCredentials(), {})
  assert.equal(writeBrowserCredentials({ DASHSCOPE_API_KEY: ' sk-test ' }).DASHSCOPE_API_KEY, true)
  assert.equal(readBrowserCredentials().DASHSCOPE_API_KEY, 'sk-test')
  assert.equal(writeBrowserCredentials({ DASHSCOPE_API_KEY: '   ' }).DASHSCOPE_API_KEY, true)
  assert.equal(readBrowserCredentials().DASHSCOPE_API_KEY, 'sk-test')
  assert.deepEqual(browserServiceFlags(), {
    LING_STUDIO_API_KEY: false,
    DASHSCOPE_API_KEY: true,
    ARK_API_KEY: false,
    FISH_API_KEY: false,
    MINIMAX_API_KEY: false,
    LISTENHUB_API_KEY: false,
    STEPFUN_API_KEY: false,
    OPENAI_API_KEY: false,
    GOOGLE_API_KEY: false,
    MUREKA_API_KEY: false,
    SINGING_ACE_API_KEY: false,
    LIVEAVATAR_API_KEY: false,
    MINICPM_O_REALTIME_URL: false,
    MINICPM_O_AUTH_TOKEN: false,
    SPEECH_TO_SPEECH_REALTIME_URL: false,
    SPEECH_TO_SPEECH_AUTH_TOKEN: false,
  })
  assert.equal(JSON.parse(globalThis.localStorage.getItem(BROWSER_CREDENTIALS_KEY)).DASHSCOPE_API_KEY, 'sk-test')
  assert.deepEqual(mergeServiceFlags({ DASHSCOPE_API_KEY: true }, { MINIMAX_API_KEY: true }).MINIMAX_API_KEY, true)
})

test('credential catalog is the only settings secret list and flags never echo secrets', () => {
  assert.deepEqual(SERVICE_CREDENTIALS.map(item => item.key), [...SERVICE_CREDENTIAL_KEYS])
  assert.equal(new Set(SERVICE_CREDENTIAL_KEYS).size, SERVICE_CREDENTIAL_KEYS.length)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('LIVEAVATAR_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('ARK_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('OPENAI_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('STEPFUN_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('GOOGLE_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('SINGING_ACE_API_KEY'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('MINICPM_O_REALTIME_URL'), true)
  assert.equal(SERVICE_CREDENTIAL_KEYS.includes('SPEECH_TO_SPEECH_REALTIME_URL'), true)
  globalThis.localStorage = memoryStorage()
  const flags = writeBrowserCredentials({ OPENAI_API_KEY: 'sk-secret-value', LIVEAVATAR_API_KEY: 'la-secret' })
  assert.equal(flags.OPENAI_API_KEY, true)
  assert.equal(flags.LIVEAVATAR_API_KEY, true)
  assert.equal(JSON.stringify(flags).includes('sk-secret-value'), false)
  assert.equal(JSON.stringify(flags).includes('la-secret'), false)
})
