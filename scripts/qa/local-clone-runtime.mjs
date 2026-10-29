import { createLocalDictation } from '../../server/src/media/local-dictation.mjs'
import { createHash } from 'node:crypto'
import { inspectCloneSample } from '../../web/src/clone-sample-quality.js'
// Opt-in real audio smoke. Never installs models/runtimes or substitutes a fake engine.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { LocalModelManager } from '../../server/src/local-models/asset-manager.mjs'
import { AudioCppRuntimeManager } from '../../server/src/local-models/runtime-manager.mjs'
import { LocalAudioCppRuntime } from '../../server/src/voice/local-runtime/service.mjs'
import { AudioCppEngineSupervisor } from '../../server/src/voice/local-runtime/engine-supervisor.mjs'
const execute = promisify(execFile)
const output = resolve(process.env.CLONE_REPORT || 'output/qa/2026-10-13/runtime-compatibility')
const directory = process.env.CLONE_CONFIG_ROOT || join(homedir(), '.config/qwaudio')
const samples = process.env.SPEECH_SAMPLES || '/tmp/lingora-real-speech'
const modelId = process.env.CLONE_MODEL || 'qwen3-tts-base-0.6b-q8'
const backend = process.platform === 'darwin' ? 'metal' : 'cpu'
await mkdir(output, { recursive: true })
const manager = new LocalModelManager({ root: join(directory, 'data/models'), statePath: join(directory, 'state/local-models.json') })
const runtimes = new AudioCppRuntimeManager({ root: join(directory, 'data/models/runtimes') })
const runtime = new LocalAudioCppRuntime({
  manager,
  supervisor: new AudioCppEngineSupervisor({ stateDirectory: join(output, 'worker-state') }),
  inspectRuntime: selected => runtimes.inspect(selected),
  runtimePath: async selected => {
    const installed = await runtimes.inspect(selected)
    if (installed.status !== 'configured') throw Object.assign(new Error(installed.detail), { code: installed.code })
    return installed
  },
  backend, outputDirectory: join(output, 'worker-output'),
})
const transcription = createLocalDictation({ env: { ...process.env, DICTATION_ASR_PROVIDER: 'omni', HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
const report = { checkedAt: new Date().toISOString(), modelId, realReferenceAudio: true, automaticDownloads: false, generatedAudio: false, cases: [] }
try {
  report.runtime = await runtimes.inspect(backend)
  for (const [name, text, referenceText] of [
    ['english', 'This is a local voice cloning test. The meeting starts at three.', 'And so my fellow Americans ask not what your country can do for you ask what you can do for your country.'],
    ['mandarin', '今天下午三点，我们一起测试本地语音克隆。', '欢迎大家来体验达摩院推出的语音识别模型。'],
  ]) {
    const referenceAudio = join(samples, `${name}.wav`)
    const entry = { name, referenceAudio, text }
    report.cases.push(entry)
    try {
      const { stdout } = await execute('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels', '-of', 'json', referenceAudio], { timeout: 10000 })
      entry.reference = JSON.parse(stdout)
      entry.referenceSha256 = createHash('sha256').update(await readFile(referenceAudio)).digest('hex')
      const { stdout: pcm } = await execute('ffmpeg', ['-v', 'error', '-i', referenceAudio, '-f', 'f32le', '-ac', '1', '-ar', '16000', 'pipe:1'], { timeout: 10000, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })
      const samples = Float32Array.from({ length: pcm.length / 4 }, (_, index) => pcm.readFloatLE(index * 4))
      entry.sampleQuality = inspectCloneSample({ sampleRate: 16000, numberOfChannels: 1, length: samples.length, getChannelData: () => samples })
      if (entry.sampleQuality.status === 'blocked') throw Object.assign(new Error(entry.sampleQuality.messages.join(' ')), { code: 'reference_sample_invalid' })
      const result = await runtime.synthesize({ modelId, text, referenceAudio, referenceText, options: { max_tokens: 384, seed: 123 } }, { signal: AbortSignal.timeout(180000) })
      const path = join(output, `${name}-clone.wav`)
      await writeFile(path, result.audio)
      const { stdout: generated } = await execute('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels', '-of', 'json', path], { timeout: 10000 })
      entry.output = JSON.parse(generated)
      entry.status = 'generated'; entry.path = path
      report.generatedAudio = true
      try {
        entry.transcription = await transcription.transcribe({ bytes: result.audio, filename: `${name}-clone.wav`, mode: 'raw' })
      } catch (error) { entry.transcriptionError = error.message }
      entry.similarityEvaluated = false
      const normalize = value => String(value || '').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
      entry.contentMatchesInput = Boolean(entry.transcription?.text) && normalize(entry.transcription.text) === normalize(text)
    } catch (error) {
      entry.status = ['model_not_installed', 'model_not_found', 'local_runtime_unavailable', 'local_runtime_upgrade_required', 'local_runtime_version_unknown'].includes(error.code) ? 'blocked' : 'failed'
      entry.code = error.code || 'clone_failed'
      entry.detail = error.message
    }
  }
} finally {
  await runtime.close()
  await transcription.close()
  report.contentChecksPassed = report.cases.length === 2 && report.cases.every(entry => entry.contentMatchesInput === true)
  report.status = report.cases.length === 2 && report.cases.every(entry => entry.status === 'generated') ? 'generated-needs-listening-review' : 'incomplete'
  await writeFile(join(output, 'real-clone.json'), JSON.stringify(report, null, 2) + '\n')
}
console.log(JSON.stringify(report, null, 2))
if (report.status === 'incomplete') process.exitCode = 2
else if (!report.contentChecksPassed) process.exitCode = 3
