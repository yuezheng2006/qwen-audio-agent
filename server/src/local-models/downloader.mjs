import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { open, rename, rm, stat, statfs } from 'node:fs/promises'
import { dirname } from 'node:path'
import { LocalModelError } from '../../../shared/local-models/schema.mjs'

function fail(code, message, details) { throw new LocalModelError(code, message, details) }

function checkUrl(url, allowedHosts, allowHttp) {
  let parsed
  try { parsed = new URL(url) } catch { fail('LOCAL_MODEL_SOURCE_NOT_ALLOWED', 'invalid model source URL') }
  if ((parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) || !allowedHosts?.includes(parsed.hostname)) fail('LOCAL_MODEL_SOURCE_NOT_ALLOWED', `model source is not allowed: ${parsed.hostname}`)
  return parsed
}

async function diskPreflight(directory, expectedBytes, minimumFreeBytes = expectedBytes) {
  if (expectedBytes == null) return
  const info = await statfs(directory)
  if (Number(info.bavail) * Number(info.bsize) < minimumFreeBytes) fail('LOCAL_MODEL_DISK_SPACE_INSUFFICIENT', 'insufficient disk space for model')
}

export async function downloadModelAsset({ url, destination, expectedBytes, sha256, etag, allowedHosts = [], allowHttp = false, signal, minimumFreeBytes, fetchImpl = globalThis.fetch, onProgress = () => {} }) {
  const source = checkUrl(url, allowedHosts, allowHttp)
  await fs.promises.mkdir(dirname(destination), { recursive: true, mode: 0o700 })
  const partPath = `${destination}.part`
  let offset = 0
  try { offset = (await stat(partPath)).size } catch {}
  await diskPreflight(dirname(destination), expectedBytes, minimumFreeBytes ?? ((expectedBytes ?? 0) - offset))
  const headers = {}
  if (offset > 0) { headers.Range = `bytes=${offset}-`; if (etag) headers['If-Range'] = etag }
  let response
  try {
    let current = source
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      response = await fetchImpl(current, { headers, signal, redirect: 'manual' })
      if (![301, 302, 303, 307, 308].includes(response.status)) break
      const location = response.headers.get('location')
      if (!location || redirects === 3) fail('LOCAL_MODEL_SOURCE_NOT_ALLOWED', 'model source redirected unsafely')
      current = checkUrl(new URL(location, current).toString(), allowedHosts, allowHttp)
    }
  } catch (error) {
    if (error?.name === 'AbortError') fail('LOCAL_MODEL_DOWNLOAD_CANCELLED', 'model download cancelled')
    if (error instanceof LocalModelError) throw error
    throw new LocalModelError('LOCAL_MODEL_DOWNLOAD_FAILED', error.message, { cause: error })
  }
  if (!response.ok && response.status !== 416) fail('LOCAL_MODEL_DOWNLOAD_FAILED', `model download returned HTTP ${response.status}`)
  if (response.status === 416 && expectedBytes != null && offset === expectedBytes) return finalize(partPath, destination, expectedBytes, sha256)
  const append = offset > 0 && response.status === 206
  if (append) {
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '')
    if (
      !match
      || Number(match[1]) !== offset
      || Number(match[2]) < offset
      || (expectedBytes != null && Number(match[3]) !== expectedBytes)
    ) fail('LOCAL_MODEL_DOWNLOAD_RANGE_INVALID', 'server returned an invalid Content-Range')
  }
  if (!append) { offset = 0; await rm(partPath, { force: true }) }
  const contentLengthHeader = response.headers.get('content-length')
  const contentLength = Number(contentLengthHeader)
  if (
    expectedBytes != null
    && contentLengthHeader !== null
    && Number.isFinite(contentLength)
    && offset + contentLength !== expectedBytes
  ) fail('LOCAL_MODEL_SIZE_MISMATCH', 'server Content-Length does not match catalog size')
  const handle = await open(partPath, append ? 'a' : 'w', 0o600)
  let received = offset
  try {
    for await (const chunk of response.body) {
      if (signal?.aborted) fail('LOCAL_MODEL_DOWNLOAD_CANCELLED', 'model download cancelled')
      received += chunk.length
      if (expectedBytes != null && received > expectedBytes) {
        fail('LOCAL_MODEL_DOWNLOAD_OVERSIZED', 'download exceeded catalog size')
      }
      await handle.write(chunk)
      onProgress(received, expectedBytes || 0)
    }
  } finally { await handle.close() }
  return finalize(partPath, destination, expectedBytes, sha256)
}

async function finalize(partPath, destination, expectedBytes, expectedSha256) {
  const file = await open(partPath, 'r')
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of file.readableWebStream()) { size += chunk.byteLength; hash.update(chunk) }
  await file.close()
  if (expectedBytes != null && size !== expectedBytes) fail('LOCAL_MODEL_SIZE_MISMATCH', `model size mismatch: ${size} != ${expectedBytes}`)
  const actual = hash.digest('hex')
  if (expectedSha256 && actual !== expectedSha256) fail('LOCAL_MODEL_CHECKSUM_MISMATCH', 'model SHA256 mismatch', { expected: expectedSha256, actual })
  await rename(partPath, destination)
  return { status: 'ready', size, sha256: actual, path: destination }
}
