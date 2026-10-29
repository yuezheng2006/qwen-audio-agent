import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { LocalAudioCppRuntime } from '../src/voice/local-runtime/service.mjs'

function wav() {
  const output = Buffer.alloc(44)
  output.write('RIFF', 0)
  output.writeUInt32LE(36, 4)
  output.write('WAVE', 8)
  return output
}

test('local runtime resolves an installed family and returns generated WAV', async t => {
  const outputDirectory = await mkdtemp(join(tmpdir(), 'qwa-runtime-'))
  t.after(() => import('node:fs/promises').then(fs => fs.rm(outputDirectory, { recursive: true, force: true })))
  const calls = []
  const runtime = new LocalAudioCppRuntime({
    manager: {
      resolveInstalled: async id => ({
        id,
        family: 'qwen3_tts',
        variant: 'customvoice',
        modelPath: '/models/qwen.gguf',
      }),
    },
    supervisor: {
      start: async selection => { calls.push(['start', selection]); return { endpoint: 'local' } },
      generate: async (payload, { outputPath }) => {
        calls.push(['generate', payload])
        await writeFile(outputPath, wav())
      },
      stop: async () => {},
    },
    runtimePath: '/runtime/audio-server',
    outputDirectory,
  })
  const result = await runtime.synthesize({
    modelId: 'qwen3',
    text: '你好',
    speaker: 'Vivian',
  })
  assert.equal(result.audio.toString('ascii', 0, 4), 'RIFF')
  assert.equal(calls[0][1].family, 'qwen3_tts')
  assert.equal(calls[1][1].request.options.speaker, 'Vivian')
})


test('runtime rejects outdated or unknown versions before starting inference', async () => {
  for (const [resolved, code] of [
    [{ path: '/runtime/server', version: 'v0.7.4' }, 'local_runtime_upgrade_required'],
    ['/custom/server', 'local_runtime_version_unknown'],
  ]) {
    const runtime = new LocalAudioCppRuntime({
      manager: { resolveInstalled: async () => ({ engineMinimum: 'v0.9.1' }) },
      supervisor: { start() { assert.fail('must not start') } },
      runtimePath: async () => resolved, outputDirectory: '/unused',
    })
    await assert.rejects(runtime.start('model'), { code })
  }
})

test('runtime passes resolved version and checks model-specific readiness without installing', async () => {
  const runtime = new LocalAudioCppRuntime({
    manager: { resolveInstalled: async () => ({ engineMinimum: 'v0.9.1' }) },
    supervisor: { start: async selected => { assert.equal(selected.runtimeVersion, 'v0.10.0'); return {} } },
    runtimePath: async () => ({ path: '/runtime/server', version: 'v0.10.0' }),
    inspectRuntime: async () => ({ status: 'configured', version: 'v0.7.4' }), outputDirectory: '/unused',
  })
  assert.equal((await runtime.readiness('model')).status, 'missing')
  await runtime.start('model')
  runtime.inspectRuntime = async () => ({ status: 'missing', detail: 'runtime missing' })
  assert.equal((await runtime.readiness('model')).detail, 'runtime missing')
  runtime.inspectRuntime = async () => ({ status: 'configured', version: 'v0.9.1' })
  assert.equal((await runtime.readiness('model')).status, 'configured')
})

test('invalid clone reference is rejected before runtime download or model loading', async () => {
  const runtime = new LocalAudioCppRuntime({
    manager: { resolveInstalled: async () => ({ family: 'qwen3_tts', variant: 'base' }) },
    supervisor: { start() { assert.fail('must not load model') } },
    runtimePath() { assert.fail('must not download runtime') }, outputDirectory: '/unused',
  })
  await assert.rejects(runtime.synthesize({ modelId: 'base', text: '你好', referenceAudio: '/missing-reference-file' }), { code: 'local_reference_unavailable' })
  await assert.rejects(runtime.synthesize({ modelId: 'base', text: '你好' }), { code: 'reference_audio_required' })
})

test('normalizes a temporary reference and output, preserves original, cleans files on failure', async t => {
  const { readFile, readdir } = await import('node:fs/promises')
  const { wav: fixture } = await import('./fixtures/pcm-wav.mjs')
  const root = await mkdtemp(join(tmpdir(), 'qwa-leveling-'))
  t.after(() => import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true })))
  const reference = join(root, 'original.wav'), source = fixture(0.02)
  await writeFile(reference, source)
  let fail = false
  const runtime = new LocalAudioCppRuntime({
    manager: { resolveInstalled: async () => ({ family: 'qwen3_tts', variant: 'base' }) },
    supervisor: { start: async () => {}, generate: async (payload, { outputPath }) => {
      assert.notEqual(payload.request.voice_ref, reference)
      assert.notDeepEqual(await readFile(payload.request.voice_ref), source)
      if (fail) throw new Error('generation failed')
      await writeFile(outputPath, source)
    } }, runtimePath: '/fixture', outputDirectory: join(root, 'output'),
  })
  const result=await runtime.synthesize({modelId:'base',text:'测试',referenceAudio:reference,includeRawAudio:true})
  assert.deepEqual(result.rawAudio, source); assert.notDeepEqual(result.audio, source)
  assert.equal(result.leveling.output.applied,true)
  assert.deepEqual(await readFile(reference),source)
  assert.deepEqual(await readdir(join(root,'output')),[])
  fail=true
  await assert.rejects(runtime.synthesize({modelId:'base',text:'测试',referenceAudio:reference}),/generation failed/)
  assert.deepEqual(await readdir(join(root,'output')),[])
})

test('explicit opt-out preserves reference path and generated bytes', async t => {
  const { wav: fixture } = await import('./fixtures/pcm-wav.mjs')
  const root = await mkdtemp(join(tmpdir(), 'qwa-leveling-off-'))
  t.after(() => import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true })))
  const reference=join(root,'ref.wav'), bytes=fixture(0.02)
  await writeFile(reference,bytes)
  const runtime=new LocalAudioCppRuntime({
    manager:{resolveInstalled:async()=>({family:'qwen3_tts',variant:'base'})},
    supervisor:{start:async()=>{},generate:async(payload,{outputPath})=>{assert.equal(payload.request.voice_ref,reference);await writeFile(outputPath,bytes)}},
    runtimePath:'/fixture',outputDirectory:join(root,'output'),
  })
  const result=await runtime.synthesize({modelId:'base',text:'测试',referenceAudio:reference,normalizeLoudness:false})
  assert.deepEqual(result.audio,bytes);assert.equal(result.leveling.output.applied,false)
})
