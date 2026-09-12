/** Stable seam shared by local workers and cloud audio providers. */
export const AUDIO_ADAPTER_API_VERSION = '1'

const KINDS = new Set(['tts', 'stt', 'audio', 'music'])
const CAPABILITY_KEYS = [
  'clone', 'design', 'edit', 'denoise', 'separation', 'paralinguistic',
  'stream', 'longform',
]

function requiredId(value) {
  const id = String(value || '').trim()
  if (!id) throw new TypeError('audio adapter id is required')
  if (!/^[a-z][a-z0-9._-]*$/.test(id)) throw new TypeError('audio adapter id is invalid')
  return id
}

export function normalizeAudioCapabilities(value = {}) {
  const source = value && typeof value === 'object' ? value : {}
  const list = key => [...new Set((Array.isArray(source[key]) ? source[key] : []).map(item => String(item).trim()).filter(Boolean))]
  return Object.freeze({
    languages: list('languages'),
    dialects: list('dialects'),
    ...Object.fromEntries(CAPABILITY_KEYS.map(key => [key, Boolean(source[key])])),
  })
}

export function defineAudioAdapter(adapter = {}) {
  if (!adapter || typeof adapter !== 'object' || Array.isArray(adapter)) {
    throw new TypeError('audio adapter must be an object')
  }
  const id = requiredId(adapter.id)
  const kind = String(adapter.kind || '').trim()
  if (!KINDS.has(kind)) throw new TypeError(`audio adapter kind is invalid: ${kind || 'missing'}`)
  if (typeof adapter.check !== 'function') throw new TypeError('audio adapter check function is required')
  if (typeof adapter.capabilities !== 'function' && (!adapter.capabilities || typeof adapter.capabilities !== 'object')) {
    throw new TypeError('audio adapter capabilities function or object is required')
  }
  const operation = kind === 'stt' ? 'transcribe' : kind === 'music' ? 'generate' : 'synthesize'
  if (typeof adapter[operation] !== 'function') throw new TypeError(`audio adapter ${operation} function is required`)
  const capabilities = normalizeAudioCapabilities(
    typeof adapter.capabilities === 'function' ? adapter.capabilities() : adapter.capabilities,
  )
  return Object.freeze({
    apiVersion: AUDIO_ADAPTER_API_VERSION,
    id,
    kind,
    capabilities,
    check: adapter.check,
    [operation]: adapter[operation],
    ...(typeof adapter.preview === 'function' ? { preview: adapter.preview } : {}),
    ...(typeof adapter.stream === 'function' ? { stream: adapter.stream } : {}),
    ...(typeof adapter.provenance === 'function' ? { provenance: adapter.provenance } : {}),
  })
}
