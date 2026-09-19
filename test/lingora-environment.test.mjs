import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { chineseSystemSpeechReady, updateCloudConfig } from '../scripts/lingora-environment.mjs'

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'lingora-config-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return join(directory, 'config.env')
}

test('system speech requires a successful voice listing containing Mandarin', () => {
  assert.equal(chineseSystemSpeechReady({ status: 0, stdout: 'Tingting zh_CN # 中文' }), true)
  assert.equal(chineseSystemSpeechReady({ status: 0, stdout: 'Samantha en_US # Hello' }), false)
  assert.equal(chineseSystemSpeechReady({ status: 1, stdout: 'Tingting zh_CN # 中文' }), false)
  assert.equal(chineseSystemSpeechReady({ status: null, error: new Error('timeout') }), false)
})

test('cloud settings preserve existing values and accept only known service keys', t => {
  const file = fixture(t)
  writeFileSync(file, '# user settings\nDASHSCOPE_API_KEY=old\nAGENT_PROTOCOL=none\n')
  updateCloudConfig(file, { DASHSCOPE_API_KEY: '', FISH_API_KEY: 'test-only', AGENT_PROTOCOL: 'changed' })
  const env = parseEnv(readFileSync(file, 'utf8'))
  assert.equal(env.DASHSCOPE_API_KEY, 'old')
  assert.equal(env.FISH_API_KEY, 'test-only')
  assert.equal(env.AGENT_PROTOCOL, 'none')
})

test('cloud settings reject extra environment lines without changing the file', t => {
  const file = fixture(t)
  writeFileSync(file, 'AGENT_PROTOCOL=none\n')
  assert.throws(() => updateCloudConfig(file, { DASHSCOPE_API_KEY: 'fake\nAGENT_PROTOCOL=changed' }))
  assert.equal(readFileSync(file, 'utf8'), 'AGENT_PROTOCOL=none\n')
})

test('cloud setting punctuation survives env parsing without becoming a comment', t => {
  const file = fixture(t)
  updateCloudConfig(file, { DASHSCOPE_API_KEY: 'fake#not-a-comment' })
  assert.equal(parseEnv(readFileSync(file, 'utf8')).DASHSCOPE_API_KEY, 'fake#not-a-comment')
})

test('cloud setting quotes and backslashes round-trip without JSON escaping', t => {
  const file = fixture(t)
  for (const value of ['fake\\token', 'fake"token', 'fake\'"token', 'fake`token']) {
    updateCloudConfig(file, { DASHSCOPE_API_KEY: value })
    assert.equal(parseEnv(readFileSync(file, 'utf8')).DASHSCOPE_API_KEY, value)
  }
})

test('unrepresentable cloud settings fail before changing existing configuration', t => {
  const file = fixture(t)
  writeFileSync(file, 'AGENT_PROTOCOL=none\n')
  assert.throws(() => updateCloudConfig(file, { DASHSCOPE_API_KEY: 'fake\'"`#token' }))
  assert.equal(readFileSync(file, 'utf8'), 'AGENT_PROTOCOL=none\n')
})

test('desktop Agent settings persist in asset directory and reread without exposing credentials', async t => {
  const { desktopConfigPath, updateDesktopConfig, savedDesktopSettings } = await import('../scripts/lingora-environment.mjs')
  const file = fixture(t)
  const asset = join(file, '..')
  const env = { QWAUDIO_CONFIG_DIR: join(asset, 'runtime-state'), QWAUDIO_DATA_DIR: asset, PATH: '' }
  assert.equal(desktopConfigPath(env), file)
  writeFileSync(file, '# preserved\nUNKNOWN_VALUE=keep\nDASHSCOPE_API_KEY=private-fixture-secret\nAGENT_PROTOCOL=custom-backend\n')
  assert.equal(savedDesktopSettings(env).agent.protocol, 'custom-backend')
  assert.equal(updateDesktopConfig(file, { AGENT_PROTOCOL: 'claude', CLAUDE_WORKSPACE: asset, CODEX_WORKSPACE: asset, QWEN_AUDIO_AGENT_BACKEND_MODEL: 'custom-model', UNKNOWN_VALUE: 'changed' }), true)
  const status = savedDesktopSettings(env)
  assert.equal(status.agent.protocol, 'claude')
  assert.equal(status.agent.claudeWorkspace, asset)
  assert.equal(status.agent.model, 'custom-model')
  assert.equal(status.services.DASHSCOPE_API_KEY, true)
  assert.equal(JSON.stringify(status).includes('private-fixture-secret'), false)
  assert.equal(parseEnv(readFileSync(file, 'utf8')).UNKNOWN_VALUE, 'keep')
  assert.equal(updateDesktopConfig(file, { AGENT_PROTOCOL: 'claude' }), false)
  assert.equal(updateDesktopConfig(file, { AGENT_PROTOCOL: 'codex' }), true)
  assert.equal(savedDesktopSettings(env).agent.protocol, 'codex')
  assert.equal(updateDesktopConfig(file, { AGENT_PROTOCOL: 'kimi' }), true)
  assert.equal(savedDesktopSettings(env).agent.protocol, 'kimi')
})

test('invalid Agent edits fail atomically and empty edits preserve saved preferences', async t => {
  const { updateDesktopConfig } = await import('../scripts/lingora-environment.mjs')
  const file = fixture(t)
  const original = 'AGENT_PROTOCOL=none\n'
  writeFileSync(file, original)
  for (const edit of [{ AGENT_PROTOCOL: 'invalid' }, { CLAUDE_WORKSPACE: 'relative' }, { CODEX_WORKSPACE: '/not-a-real-lingora-fixture-directory' }, { QWEN_AUDIO_AGENT_BACKEND_MODEL: 'bad\nline' }]) {
    assert.throws(() => updateDesktopConfig(file, { FISH_API_KEY: 'valid-fixture', ...edit }))
    assert.equal(readFileSync(file, 'utf8'), original)
  }
  assert.equal(updateDesktopConfig(file, { AGENT_PROTOCOL: '' }), false)
})

test('Agent executable diagnostics inspect files without executing them', async t => {
  const { agentExecutable } = await import('../scripts/lingora-environment.mjs')
  const file = fixture(t)
  writeFileSync(file, '#!/bin/sh\nexit 99\n', { mode: 0o700 })
  assert.deepEqual(agentExecutable('claude', { CLAUDE_CODE_EXECUTABLE: file }), { installed: true, path: file })
  assert.deepEqual(agentExecutable('codex', { PATH: '/not-installed' }), { installed: false, path: null })
})

test('Gateway mode and desktop settings resolve the same asset config with runtime directories separated', async t => {
  const { resolveUserConfigPath } = await import('../scripts/lib/runtime-config-file.mjs')
  const { desktopConfigPath } = await import('../scripts/lingora-environment.mjs')
  const file = fixture(t)
  const base = join(file, '..')
  for (const env of [{ QWAUDIO_CONFIG_DIR: base }, { QWAUDIO_CONFIG_DIR: join(base, 'state'), QWAUDIO_DATA_DIR: base }]) {
    assert.equal(resolveUserConfigPath(env), file)
    assert.equal(desktopConfigPath(env), file)
  }
})

test('desktop configure command persists Agent settings and a separate status process rereads them', async t => {
  const { spawnSync } = await import('node:child_process')
  const file = fixture(t)
  const base = join(file, '..')
  const env = { ...process.env, QWAUDIO_CONFIG_DIR: join(base, 'runtime'), QWAUDIO_DATA_DIR: base, QWEN_AUDIO_AGENT_RUNTIME_ROOT: join(base, 'isolated'), AGENT_PROTOCOL: 'none' }
  const configure = spawnSync(process.execPath, ['scripts/lingora-environment.mjs', 'configure'], {
    env, input: JSON.stringify({ AGENT_PROTOCOL: 'codex', CODEX_WORKSPACE: base, FISH_API_KEY: 'subprocess-private-fixture' }), encoding: 'utf8', timeout: 30000,
  })
  assert.equal(configure.status, 0, configure.stderr)
  const saved = JSON.parse(configure.stdout)
  assert.equal(saved.restartRequired, true)
  assert.equal(saved.saved, true)
  const status = spawnSync(process.execPath, ['scripts/lingora-environment.mjs', 'status'], { env, encoding: 'utf8', timeout: 30000 })
  assert.equal(status.status, 0, status.stderr)
  const reopened = JSON.parse(status.stdout)
  assert.equal(reopened.agent.protocol, 'codex')
  assert.equal(reopened.agent.codexWorkspace, base)
  assert.equal(reopened.configPath, file)
  assert.equal(reopened.restartRequired, false)
  assert.equal((configure.stdout + status.stdout).includes('subprocess-private-fixture'), false)
})


test('explicit empty workspace and model clear saved overrides while blank secrets remain unchanged', async t => {
  const { updateDesktopConfig, savedDesktopSettings } = await import('../scripts/lingora-environment.mjs')
  const file = fixture(t)
  const base = join(file, '..')
  const env = { QWAUDIO_DATA_DIR: base, QWAUDIO_CONFIG_DIR: join(base, 'runtime'), PATH: '' }
  writeFileSync(file, `AGENT_PROTOCOL=claude\nCLAUDE_WORKSPACE="${base}"\nQWEN_AUDIO_AGENT_BACKEND_MODEL=old-model\nFISH_API_KEY=private-fixture\n`)
  assert.equal(updateDesktopConfig(file, { CLAUDE_WORKSPACE: '', QWEN_AUDIO_AGENT_BACKEND_MODEL: '', FISH_API_KEY: '', AGENT_PROTOCOL: '' }), true)
  const reread = savedDesktopSettings(env)
  assert.equal(reread.agent.claudeWorkspace, '')
  assert.equal(reread.agent.model, '')
  assert.equal(reread.agent.protocol, 'claude')
  assert.equal(reread.services.FISH_API_KEY, true)
})

test('local media configuration validates paths and loopback URLs and never exposes its secret', async () => {
  const { updateDesktopConfig, savedDesktopSettings } = await import('../scripts/lingora-environment.mjs')
  const { mkdtempSync, writeFileSync, readFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'lingora-media-config-'))
  const path = join(root, 'config.env')
  const script = join(root, 'inference.py')
  writeFileSync(script, '# fixture')
  updateDesktopConfig(path, { SINGING_ACE_URL: 'http://127.0.0.1:8001', SINGING_SEED_SCRIPT: script, SINGING_ACE_API_KEY: 'fixture-secret' })
  const before = readFileSync(path, 'utf8')
  assert.throws(() => updateDesktopConfig(path, { SINGING_ACE_URL: 'https://remote.example', SINGING_SEED_SCRIPT: '' }))
  assert.equal(readFileSync(path, 'utf8'), before)
  assert.throws(() => updateDesktopConfig(path, { SINGING_SEED_SCRIPT: '/does-not-exist' }))
  updateDesktopConfig(path, { SINGING_SEED_SCRIPT: '' })
  assert.match(readFileSync(path, 'utf8'), /SINGING_SEED_SCRIPT=""/)
  const snapshot = savedDesktopSettings({ QWAUDIO_DATA_DIR: root, QWAUDIO_CONFIG_DIR: join(root, 'runtime'), SINGING_ACE_API_KEY: 'fixture-secret' })
  assert.equal(snapshot.services.SINGING_ACE_API_KEY, true)
  assert.equal(JSON.stringify(snapshot).includes('fixture-secret'), false)
})

test('online music configuration validates regions, preserves blank keys and masks credentials', async () => {
  const { updateDesktopConfig, savedDesktopSettings } = await import('../scripts/lingora-environment.mjs')
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = mkdtempSync(join(tmpdir(), 'lingora-online-config-'))
  try {
    const path = join(root, 'config.env')
    updateDesktopConfig(path, { MINIMAX_API_KEY: 'minimax-fixture', MUREKA_API_KEY: 'mureka-fixture', SINGING_MINIMAX_REGION: 'global', SINGING_MUREKA_REGION: 'china' })
    const before = readFileSync(path, 'utf8')
    assert.throws(() => updateDesktopConfig(path, { SINGING_MUREKA_REGION: 'https://invalid.example' }))
    assert.equal(readFileSync(path, 'utf8'), before)
    assert.equal(updateDesktopConfig(path, { MUREKA_API_KEY: '' }), false)
    const snapshot = savedDesktopSettings({ QWAUDIO_DATA_DIR: root, QWAUDIO_CONFIG_DIR: join(root, 'runtime') })
    assert.equal(snapshot.services.MUREKA_API_KEY, true)
    assert.equal(snapshot.services.MINIMAX_API_KEY, true)
    assert.equal(snapshot.media.SINGING_MUREKA_REGION, 'china')
    assert.equal(JSON.stringify(snapshot).includes('-fixture'), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
