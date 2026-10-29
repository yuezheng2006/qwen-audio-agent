import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createConfiguredMemoryProvider } from '../src/memory/provider-factory.mjs'

function jsonResponse(body, status = 200) {
  return {
    ok: status < 400,
    status,
    async json() { return body },
  }
}

test('evermind keeps the markdown snapshot and syncs new text to local EverOS', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'evermind-memory-'))
  const calls = []
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) })
    if (String(url).endsWith('/search')) {
      return jsonResponse({
        data: { episodes: [{ id: 'ep1', summary: '记得探针' }] },
      })
    }
    return jsonResponse({ data: { status: 'extracted', message_count: 1 } })
  }
  const provider = createConfiguredMemoryProvider({
    config: {
      memoryProvider: 'evermind',
      evermind: { mode: 'oss', baseUrl: 'http://127.0.0.1:8088', userIdPrefix: 'qwa' },
      userModelPath: join(dir, 'USER.md'),
      frontendMemoryPath: join(dir, 'MEMORY.md'),
      personalOwnerId: 'user_personal',
    },
    logger: { warn() {} },
    env: { EVERMIND_MODE: 'oss' },
  })
  provider.fetchImpl = fetchImpl
  writeFileSync(join(dir, 'USER.md'), '# USER\n')
  writeFileSync(join(dir, 'MEMORY.md'), '# MEMORY\n')
  assert.equal(provider.describe().key, 'evermind')
  const applied = await provider.apply('user_personal', [{
    document: 'memory',
    append: '- 探针',
  }])
  assert.equal(applied.changed, 1)
  assert.match(provider.list('user_personal', { scope: 'memory' })[0].content, /探针/)
  assert.equal(calls.length, 2)
  assert.match(calls[0].url, /\/api\/v1\/memory\/add$/)
  assert.equal(calls[0].body.messages[0].sender_id, 'qwa_user_personal')
  assert.match(calls[1].url, /\/api\/v1\/memory\/flush$/)
  const found = await provider.query('user_personal', '探针')
  assert.match(found.context, /记得探针/)
  rmSync(dir, { recursive: true, force: true })
})

test('evermind keeps a successful markdown write when EverOS sync fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'evermind-memory-'))
  try {
    const provider = createConfiguredMemoryProvider({
      config: {
        memoryProvider: 'evermind',
        evermind: { mode: 'oss', baseUrl: 'http://127.0.0.1:8088' },
        userModelPath: join(dir, 'USER.md'),
        frontendMemoryPath: join(dir, 'MEMORY.md'),
        personalOwnerId: 'user_personal',
      },
      logger: { warn() {} },
      env: { EVERMIND_MODE: 'oss' },
    })
    provider.fetchImpl = async () => jsonResponse({ detail: 'unavailable' }, 503)
    writeFileSync(join(dir, 'USER.md'), '# USER\n')
    writeFileSync(join(dir, 'MEMORY.md'), '# MEMORY\n')

    const result = await provider.apply('user_personal', [{
      document: 'memory',
      append: '- 即使 EverOS 暂时不可用也保留',
    }])

    assert.equal(result.changed, 1)
    assert.match(readFileSync(join(dir, 'MEMORY.md'), 'utf8'), /EverOS 暂时不可用/u)
    assert.equal(provider.health().ok, false)
    assert.match(provider.health().warning, /unavailable/u)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('evermind rejects cloud mode and local remains the file-only fallback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'evermind-memory-'))
  try {
    const config = {
      userModelPath: join(dir, 'USER.md'),
      frontendMemoryPath: join(dir, 'MEMORY.md'),
      personalOwnerId: 'user_personal',
    }
    assert.throws(() => createConfiguredMemoryProvider({
      config: { ...config, memoryProvider: 'evermind' },
      logger: { warn() {} },
      env: { EVERMIND_MODE: 'cloud' },
    }), /只接本机 EverOS/u)
    assert.equal(createConfiguredMemoryProvider({
      config: { ...config, memoryProvider: 'local' },
      logger: { warn() {} },
      env: {},
    }).describe().key, 'markdown')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
