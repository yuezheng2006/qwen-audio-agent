import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalAudioCppRuntime } from '../src/voice/local-runtime/service.mjs'
import { wav } from './fixtures/pcm-wav.mjs'

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }

async function fixture(t, generate) {
  const outputDirectory = await mkdtemp(join(tmpdir(), 'runtime-scheduling-'))
  t.after(() => rm(outputDirectory, { recursive: true, force: true }))
  const events = []
  let selected
  const runtime = new LocalAudioCppRuntime({
    manager: { resolveInstalled: async id => ({ id, family: 'qwen3_tts', variant: 'customvoice' }) },
    supervisor: {
      start: async model => { selected = model.id; events.push(`start:${selected}`) },
      generate: async (payload, options) => {
        events.push(`generate:${selected}`)
        await generate?.(selected, options)
        await writeFile(options.outputPath, wav(0.1))
        events.push(`done:${selected}`)
      },
      stop: async () => { events.push('stop') },
    }, runtimePath: '/fixture', outputDirectory,
  })
  const synthesize = (modelId, signal) => runtime.synthesize({ modelId, text: '你好', speaker: 'Vivian' }, { signal })
  return { runtime, events, synthesize }
}

test('model switch waits for preceding generation and a cancelled queued job never starts', async t => {
  const entered = deferred(), release = deferred()
  const { runtime, events, synthesize } = await fixture(t, async id => { if (id === 'A') { entered.resolve(); await release.promise } })
  const first = synthesize('A'); await entered.promise
  const controller = new AbortController()
  const second = synthesize('B', controller.signal)
  const third = synthesize('C')
  controller.abort()
  await assert.rejects(second, { name: 'AbortError' })
  assert.deepEqual(events, ['start:A', 'generate:A'])
  release.resolve(); await first; await third
  assert.deepEqual(events, ['start:A', 'generate:A', 'done:A', 'start:C', 'generate:C', 'done:C'])
  await runtime.close()
})

test('active cancellation retires the engine before retry; close rejects new work', async t => {
  const entered = deferred()
  const { runtime, events, synthesize } = await fixture(t, async (id, { signal }) => {
    if (id === 'A') {
      entered.resolve()
      await new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    }
  })
  const controller = new AbortController()
  const first = synthesize('A', controller.signal); await entered.promise
  const next = synthesize('B')
  controller.abort(); await assert.rejects(first, { name: 'AbortError' }); await next
  assert.deepEqual(events, ['start:A', 'generate:A', 'stop', 'start:B', 'generate:B', 'done:B'])
  await runtime.close()
  assert.equal(runtime.status('B').status, 'stopped')
  await assert.rejects(synthesize('C'), /已关闭/)
})

test('failed generation does not poison the queue; explicit model start also waits', async t => {
  const entered = deferred(), release = deferred()
  const { runtime, events, synthesize } = await fixture(t, async id => {
    if (id === 'A') { entered.resolve(); await release.promise; throw new Error('failed generation') }
  })
  const first = synthesize('A'); await entered.promise
  const failed = assert.rejects(first, /failed generation/)
  const start = runtime.start('B')
  assert.deepEqual(events, ['start:A', 'generate:A'])
  release.resolve(); await failed; await start
  assert.deepEqual(events, ['start:A', 'generate:A', 'start:B'])
  await runtime.close()
})
