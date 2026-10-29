import { releaseVersion } from './runtime-compatibility.mjs'
export const CATALOG_SCHEMA = 'qwen-audio-agent/local-model-catalog/v1'
export const MANIFEST_SCHEMA = 'qwen-audio-agent/local-model-manifest/v1'
export const STATE_SCHEMA = 'qwen-audio-agent/local-model-state/v1'

export class LocalModelError extends Error {
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'LocalModelError'
    this.code = code
    Object.assign(this, details)
  }
}

const idPattern = /^[a-z0-9][a-z0-9._-]*$/

function invalid(message, details) {
  throw new LocalModelError('LOCAL_MODEL_CATALOG_INVALID', message, details)
}

export function validateCatalog(catalog) {
  if (!catalog || catalog.schema !== CATALOG_SCHEMA || catalog.version !== 1 || !Array.isArray(catalog.models)) {
    invalid('invalid local model catalog header')
  }
  if (
    catalog.engine?.name !== 'audio.cpp'
    || !catalog.engine.version
    || !catalog.sources
    || typeof catalog.sources !== 'object'
  ) invalid('invalid local model engine or sources')
  if (catalog.engine.minimum && !releaseVersion(catalog.engine.minimum)) invalid('invalid engine minimum version')
  for (const [name, template] of Object.entries(catalog.sources)) {
    let parsed
    try { parsed = new URL(String(template).replace('{remotePath}', 'model.gguf')) } catch {
      invalid(`invalid source template: ${name}`)
    }
    if (parsed.protocol !== 'https:' || !String(template).includes('{remotePath}')) {
      invalid(`source template must use HTTPS and include remotePath: ${name}`)
    }
  }
  const ids = new Set()
  for (const model of catalog.models) {
    if (!model || typeof model !== 'object' || !idPattern.test(model.id || '') || ids.has(model.id)) invalid(`invalid or duplicate model id: ${model?.id}`)
    if (model.format !== 'gguf' || model.engine !== 'audio.cpp') invalid(`unsupported model format or engine: ${model.id}`)
    if (!['index_tts2', 'voxcpm2', 'omnivoice', 'qwen3_tts'].includes(model.family)) invalid(`unsupported model family: ${model.id}`)
    if (!model.name || !model.version || !model.precision || !model.remotePath) invalid(`missing model metadata: ${model.id}`)
    if (model.engineMinimum && !releaseVersion(model.engineMinimum)) invalid(`invalid model minimum version: ${model.id}`)
    if (!model.license?.spdx) invalid(`missing license metadata: ${model.id}`)
    if (!Number.isSafeInteger(model.size) || model.size <= 0) invalid(`invalid model size: ${model.id}`)
    if (!/^[a-f0-9]{64}$/.test(model.sha256)) invalid(`invalid model checksum: ${model.id}`)
    ids.add(model.id)
  }
  return catalog
}

export function validateManifest(manifest) {
  if (!manifest || manifest.schema !== MANIFEST_SCHEMA || manifest.version !== 1 || !idPattern.test(manifest.id || '') || manifest.status !== 'ready') {
    throw new LocalModelError('LOCAL_MODEL_MANIFEST_INVALID', 'invalid local model manifest')
  }
  if (!Number.isSafeInteger(manifest.size) || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
    throw new LocalModelError('LOCAL_MODEL_MANIFEST_INVALID', 'manifest checksum or size is invalid')
  }
  return manifest
}

export function validateState(state) {
  if (!state || state.schema !== STATE_SCHEMA || state.version !== 1 || !state.assets || typeof state.assets !== 'object' || Array.isArray(state.assets)) {
    throw new LocalModelError('LOCAL_MODEL_STATE_INVALID', 'invalid local model state')
  }
  return state
}
