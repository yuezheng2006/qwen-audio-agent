// Load before production modules: their default stores are constructed at import.
// Each test worker owns its own directory, never the user's running Gateway.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const directory = mkdtempSync(join(tmpdir(), 'lingora-test-runtime-'))
process.env.QWAUDIO_CONFIG_DIR = join(directory, 'runtime')
process.env.QWAUDIO_DATA_DIR = join(directory, 'data')
process.env.QWEN_AUDIO_AGENT_TASK_STATE_PATH = join(directory, 'tasks.json')
process.env.LINGORA_TEST_RUNTIME_DIRECTORY = directory
process.once('exit', () => rmSync(directory, { recursive: true, force: true }))
