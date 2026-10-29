import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { resolveRuntimePaths } from '../shared/runtime-paths.mjs'
import { SILERO_MODEL_SHA256, SILERO_MODEL_URL } from '../server/src/voice/cascade/silero-vad.mjs'

const destination = process.env.CASCADE_VAD_MODEL_PATH || resolve(resolveRuntimePaths().modelDirectory, 'silero-vad', 'silero_vad.onnx')
const hash = data => createHash('sha256').update(data).digest('hex')
let installed = false
try { installed = hash(await readFile(destination)) === SILERO_MODEL_SHA256 } catch { /* not installed */ }
if (!installed) {
  const source = process.argv[2]
  let data
  if (source) data = await readFile(resolve(source))
  else {
    const response = await fetch(SILERO_MODEL_URL, { signal: AbortSignal.timeout(60000) })
    if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`)
    data = Buffer.from(await response.arrayBuffer())
  }
  if (hash(data) !== SILERO_MODEL_SHA256) throw new Error('Silero model checksum mismatch; existing model preserved')
  await mkdir(dirname(destination), { recursive: true })
  const temporary = `${destination}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 })
    await rename(temporary, destination)
  } finally { await rm(temporary, { force: true }) }
}
console.log(`Silero VAD verified: ${destination}\nEnable with CASCADE_VAD_PROVIDER=silero and restart the Gateway.`)
