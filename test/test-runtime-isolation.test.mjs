import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

test('test workers keep default Gateway task writes outside inherited user directories', () => {
  const canary = mkdtempSync(join(tmpdir(), 'lingora-isolation-canary-'))
  const marker = join(canary, 'tasks.json')
  writeFileSync(marker, 'untouched')
  try {
    execFileSync(process.execPath, ['--import', resolve('scripts/test-runtime-isolation.mjs'), '--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { existsSync } from 'node:fs';
      import { config } from './server/src/core/config.mjs';
      import { taskManager, taskStore } from './server/src/task/task-manager.mjs';
      const root = process.env.LINGORA_TEST_RUNTIME_DIRECTORY;
      for (const path of [config.configDirectory, config.dataDirectory, config.taskStatePath]) assert.ok(path.startsWith(root + '/'));
      const task = taskManager.create({ ownerId: 'isolated-test', sessionId: 'probe', objective: 'test fixture', runner: async () => ({ content: 'fixture result' }) });
      await taskManager.wait(task.id);
      await taskStore.flush();
      assert.ok(existsSync(config.taskStatePath));
    `], { cwd: resolve('.'), env: { ...process.env, QWAUDIO_CONFIG_DIR: canary, QWAUDIO_DATA_DIR: canary, QWEN_AUDIO_AGENT_TASK_STATE_PATH: marker }, timeout: 15000, stdio: 'pipe' })
    assert.equal(readFileSync(marker, 'utf8'), 'untouched')
    assert.deepEqual(readdirSync(canary), ['tasks.json'])
  } finally { rmSync(canary, { recursive: true, force: true }) }
})
