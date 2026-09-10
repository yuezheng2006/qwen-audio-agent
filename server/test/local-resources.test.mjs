import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { LocalResources } from '../src/resources/local-resources.mjs'
import { registerLocalResourceRoutes } from '../src/resources/routes.mjs'
import { AcpBackendAdapter } from '../src/agent/acp-backend-adapter.mjs'
import { AcpSessionToolServer } from '../src/agent/acp-session-tools.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'lingora-resources-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const folder = join(root, 'documents'); fs.mkdirSync(folder)
  fs.writeFileSync(join(folder, 'note.txt'), '青禾书屋的公开说明')
  const directory = join(root, 'store')
  return { root, folder, directory, resources: new LocalResources({ directory }) }
}

test('local resource grants enforce ownership, revoke, traversal, symlink and changed-root boundaries', t => {
  const { root, folder, resources } = fixture(t)
  const item = resources.grant('a', { path: folder, kind: 'directory', duration: 'runtime' })
  assert.equal(resources.read('a', { resource_id: item.id, relative_path: 'note.txt' }).text, '青禾书屋的公开说明')
  assert.equal(resources.list('b').length, 0)
  assert.throws(() => resources.read('b', { resource_id: item.id }), /不存在/)
  assert.throws(() => resources.revoke('b', item.id), /不存在/)
  assert.throws(() => resources.read('a', { resource_id: item.id, relative_path: '../outside' }), /相对路径/)
  fs.writeFileSync(join(root, 'outside'), 'SECRET')
  fs.symlinkSync(join(root, 'outside'), join(folder, 'link'))
  assert.throws(() => resources.read('a', { resource_id: item.id, relative_path: 'link' }), /符号链接/)
  assert.equal(resources.entries('a', { resource_id: item.id }).entries.length, 1)
  fs.renameSync(folder, `${folder}-old`); fs.mkdirSync(folder)
  assert.throws(() => resources.entries('a', { resource_id: item.id }), /根路径已改变/)
  resources.revoke('a', item.id)
  assert.throws(() => resources.entries('a', { resource_id: item.id }), /已撤销/)
})

test('local resources persist only persistent grants and fail closed on corrupt or unwritable store', t => {
  const { folder, directory, resources } = fixture(t)
  const a = resources.grant('a', { path: folder, kind: 'directory', duration: 'persistent' })
  resources.grant('a', { path: join(folder, 'note.txt'), kind: 'file', duration: 'runtime' })
  const next = new LocalResources({ directory })
  assert.deepEqual(next.list('a').map(item => item.id), [a.id])
  const downgraded = next.grant('a', { path: folder, kind: 'directory', duration: 'runtime' })
  assert.equal(downgraded.id, a.id)
  assert.equal(next.list('a').length, 1)
  assert.equal(new LocalResources({ directory }).list('a').length, 0)
  next.revoke('a', a.id)
  assert.equal(new LocalResources({ directory }).list('a').length, 0)
  fs.writeFileSync(join(directory, 'local-resources.json'), 'broken')
  assert.throws(() => new LocalResources({ directory }).list('a'), /停止授权/)
  const failed = new LocalResources({ directory: join(directory, 'local-resources.json') })
  assert.throws(() => failed.grant('a', { path: folder, kind: 'directory', duration: 'persistent' }))
  assert.equal(failed.resources.size, 0)
})

test('local resource reads bound text output and reject binary documents', t => {
  const { folder, resources } = fixture(t)
  const item = resources.grant('a', { path: folder, kind: 'directory', duration: 'runtime' })
  fs.writeFileSync(join(folder, 'large.txt'), '中'.repeat(100000))
  const read = resources.read('a', { resource_id: item.id, relative_path: 'large.txt' })
  assert.ok(Buffer.byteLength(read.text) <= 65536); assert.equal(read.truncated, true)
  fs.writeFileSync(join(folder, 'book.pdf'), '%PDF-1.7')
  assert.throws(() => resources.read('a', { resource_id: item.id, relative_path: 'book.pdf' }), /仅支持/)
})

test('local resource authenticated HTTP grants feed owner-bound MCP reads and revocation', async t => {
  const { folder, resources } = fixture(t)
  const app = express(); app.use(express.json())
  // Isolated fixture identity, never a production authentication override.
  app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-test-owner'] }; next() })
  registerLocalResourceRoutes(app, { resources, toolsSupported: true })
  const server = await new Promise(resolve => { const handle = app.listen(0, '127.0.0.1', () => resolve(handle)) })
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}/api/local-resources`
  assert.equal((await fetch(base)).status, 401)
  const result = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-owner': 'a' }, body: JSON.stringify({ path: folder, kind: 'directory', duration: 'runtime', ownerId: 'b' }) })
  const { resource } = await result.json(); assert.ok(resource.id)
  const foreign = await fetch(base, { headers: { 'x-test-owner': 'b' } }); assert.deepEqual((await foreign.json()).resources, [])
  const mcp = new AcpSessionToolServer(); t.after(() => mcp.close())
  const context = AcpBackendAdapter.prototype.toolContext.call({ localResources: resources }, { ownerId: 'a' })
  const registration = await mcp.register(context)
  const call = async () => {
    const response = await fetch(registration.descriptor.url, { method: 'POST', headers: { Authorization: registration.descriptor.headers[0].value, 'content-type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'qwen_audio_agent_resource_read', arguments: { resource_id: resource.id, relative_path: 'note.txt', ownerId: 'b' } } }) })
    const body = await response.text()
    const json = body.startsWith('event:') ? body.split('\n').find(line => line.startsWith('data: ')).slice(6) : body
    return JSON.parse(json).result
  }
  assert.match((await call()).content[0].text, /青禾书屋/)
  assert.equal((await fetch(`${base}/${resource.id}`, { method: 'DELETE', headers: { 'x-test-owner': 'b' } })).status, 404)
  assert.equal((await fetch(`${base}/${resource.id}`, { method: 'DELETE', headers: { 'x-test-owner': 'a' } })).status, 200)
  assert.equal((await call()).isError, true)
})
