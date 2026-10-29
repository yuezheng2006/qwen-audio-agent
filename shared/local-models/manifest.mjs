import { MANIFEST_SCHEMA, validateManifest } from './schema.mjs'

export function createLocalModelManifest({ id, size, sha256, source, now = new Date().toISOString() }) {
  return validateManifest({ schema: MANIFEST_SCHEMA, version: 1, id, status: 'ready', size, sha256, source, installedAt: now })
}
