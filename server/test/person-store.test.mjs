import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPersonBundle } from '../../shared/person-bundle.mjs'
import { loadPersonBundle, savePersonBundle } from '../src/conversation/person-store.mjs'

test('person store round-trips an imported bundle onto disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qwaudio-persons-'))
  try {
    const saved = savePersonBundle(dir, createPersonBundle({
      person: { id: 'host', displayName: '东道主' },
      traits: { identity: ['本地朋友'], style: ['说话慢一点'] },
    }))
    assert.equal(saved.person.id, 'host')
    const voice = readFileSync(join(dir, 'host', 'VOICE.md'), 'utf8')
    assert.match(voice, /说话慢一点/)
    const loaded = loadPersonBundle('host', { personsDir: dir })
    assert.equal(loaded.person.displayName, '东道主')
    assert.deepEqual(loaded.traits.style, ['说话慢一点'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
