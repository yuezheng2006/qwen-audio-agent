// Replays official fixtures through the production detector; no microphone or cloud.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WAKE_WORD_MODEL_NAME, WAKE_WORD_MODEL_FILES } from '../../desktop/src/wake-word/model-manager.mjs'

const cacheRoot = process.argv[2]
if (!cacheRoot || process.argv.length !== 3) {
  throw new Error('Usage: node scripts/test/wake-word-official-suite.mjs CACHE_ROOT (parent of the model directory, including test_wavs)')
}
const modelDirectory = resolve(cacheRoot, WAKE_WORD_MODEL_NAME)
for (const file of Object.values(WAKE_WORD_MODEL_FILES)) {
  if (!existsSync(resolve(modelDirectory, file))) throw new Error(`Missing local model file: ${file}`)
}
const reference = JSON.parse(readFileSync(new URL('../../docs/research/kws-official-results-2026-10-06.json', import.meta.url), 'utf8'))
const script = fileURLToPath(new URL('./wake-word-smoke.mjs', import.meta.url))
let failures = 0
for (const test of reference.cases) {
  const wav = resolve(modelDirectory, test.fixture)
  const hash = createHash('sha256').update(readFileSync(wav)).digest('hex')
  if (hash !== test.sha256) throw new Error(`Fixture checksum mismatch: ${test.fixture}`)
  const run = spawnSync(process.execPath, [script, '--model-root', resolve(cacheRoot),
    '--wav', wav, '--phrases', test.phrases,
    test.expectedDetection ? '--expect-detection' : '--expect-no-detection'],
  { encoding: 'utf8', timeout: 60000, maxBuffer: 4 * 1024 * 1024 })
  // The native runtime may print initialization diagnostics before the JSON.
  let result
  try {
    result = JSON.parse(run.stdout.slice(run.stdout.lastIndexOf('\n{') + 1))
  } catch {
    result = { error: run.error?.message || run.stderr || run.stdout }
  }
  const passed = run.status === 0 && typeof result.detections === 'number'
    && (result.detections > 0) === test.expectedDetection
  if (!passed) failures++
  console.log(JSON.stringify({ ...result, fixture: test.fixture, passed }))
}
console.log(JSON.stringify({ cases: reference.cases.length, failures, benchmark: false }))
if (failures) process.exitCode = 1
