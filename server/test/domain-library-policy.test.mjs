import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDomainLibraryEnabled } from '../../shared/domain-library-policy.mjs'

test('domain library defaults on only for the desktop host', () => {
  assert.equal(resolveDomainLibraryEnabled({ QWEN_AUDIO_AGENT_DESKTOP: '1' }), true)
  assert.equal(resolveDomainLibraryEnabled({}), false)
  assert.equal(resolveDomainLibraryEnabled({ QWEN_AUDIO_AGENT_DESKTOP: '0' }), false)
  assert.equal(resolveDomainLibraryEnabled({ QWEN_AUDIO_AGENT_DESKTOP: 'true' }), false)
})

test('explicit domain library configuration overrides desktop defaults', () => {
  for (const host of [{}, { QWEN_AUDIO_AGENT_DESKTOP: '1' }]) {
    assert.equal(resolveDomainLibraryEnabled({ ...host, QWEN_AUDIO_DOMAIN_LIBRARY: 'on' }), true)
    assert.equal(resolveDomainLibraryEnabled({ ...host, QWEN_AUDIO_DOMAIN_LIBRARY: ' ON ' }), true)
    assert.equal(resolveDomainLibraryEnabled({ ...host, QWEN_AUDIO_DOMAIN_LIBRARY: 'off' }), false)
    assert.equal(resolveDomainLibraryEnabled({ ...host, QWEN_AUDIO_DOMAIN_LIBRARY: ' OFF ' }), false)
    assert.equal(resolveDomainLibraryEnabled({ ...host, QWEN_AUDIO_DOMAIN_LIBRARY: 'unknown' }), false)
  }
})

test('blank domain library values use the host default without mutating env', () => {
  const desktop = Object.freeze({ QWEN_AUDIO_AGENT_DESKTOP: '1', QWEN_AUDIO_DOMAIN_LIBRARY: '  ' })
  assert.equal(resolveDomainLibraryEnabled(desktop), true)
  assert.equal(resolveDomainLibraryEnabled({ QWEN_AUDIO_DOMAIN_LIBRARY: '' }), false)
})
