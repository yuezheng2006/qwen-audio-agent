import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { downloadModelAsset } from '../server/src/local-models/downloader.mjs'

test('resumes a same-disk part file with Range and verifies size and sha256', async t => {
  const body = Buffer.from('0123456789abcdef')
  const sha256 = createHash('sha256').update(body).digest('hex')
  const root = await mkdtemp(join(tmpdir(), 'qwa-local-model-download-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const partPath = join(root, 'model.gguf.part')
  const destination = join(root, 'model.gguf')
  fs.writeFileSync(partPath, body.subarray(0, 8))
  const result = await downloadModelAsset({
    url: 'http://127.0.0.1/model.gguf',
    destination,
    expectedBytes: body.length,
    sha256,
    etag: 'etag-1',
    allowedHosts: ['127.0.0.1'],
    allowHttp: true,
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Range, 'bytes=8-')
      assert.equal(options.headers['If-Range'], 'etag-1')
      return new Response(body.subarray(8), { status: 206, headers: { 'content-length': '8', etag: 'etag-1', 'content-range': 'bytes 8-15/16' } })
    },
  })
  assert.equal(result.status, 'ready')
  assert.deepEqual(fs.readFileSync(destination), body)
  assert.equal(fs.existsSync(partPath), false)
})

test('rejects non-HTTPS or non-whitelisted sources before making a request', async () => {
  await assert.rejects(() => downloadModelAsset({
    url: 'http://example.invalid/model.gguf',
    destination: '/tmp/model.gguf',
    allowedHosts: ['example.invalid'],
  }), { code: 'LOCAL_MODEL_SOURCE_NOT_ALLOWED' })
})

test('accepts a chunked body without Content-Length but still enforces final size and hash', async t => {
  const body = Buffer.from('real-size-checked')
  const root = await mkdtemp(join(tmpdir(), 'qwa-chunked-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const options = { url: 'https://example.test/model', destination: join(root, 'model'), allowedHosts: ['example.test'], expectedBytes: body.length, sha256: createHash('sha256').update(body).digest('hex'), fetchImpl: async () => new Response(body) }
  assert.equal((await downloadModelAsset(options)).status, 'ready')
  await assert.rejects(downloadModelAsset({ ...options, sha256: '0'.repeat(64) }), { code: 'LOCAL_MODEL_CHECKSUM_MISMATCH' })
})
