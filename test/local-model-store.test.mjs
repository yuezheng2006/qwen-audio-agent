import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LocalModelStore } from '../server/src/local-models/store.mjs'

test('persists versioned state atomically and recovers corrupt state', async t => {
  const root = await mkdtemp(join(tmpdir(), 'qwa-local-model-store-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const statePath = join(root, 'state.json')
  const store = new LocalModelStore({ statePath })
  await store.save({ assets: { demo: { status: 'ready' } } })
  assert.equal((await store.load()).assets.demo.status, 'ready')
  fs.writeFileSync(statePath, '{broken')
  const recovered = await store.load()
  assert.deepEqual(recovered.assets, {})
  assert.ok(fs.readdirSync(root).some(name => name.startsWith('state.json.corrupt-')))
})
