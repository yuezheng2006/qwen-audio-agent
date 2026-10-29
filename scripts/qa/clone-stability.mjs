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
const output = resolve(process.env.CLONE_REPORT || 'output/qa/2026-10-14/clone-stability')
const directory = process.env.CLONE_CONFIG_ROOT || join(homedir(), '.config/qwaudio')
const samples = process.env.SPEECH_SAMPLES || 'output/qa/2026-10-13/clone-listening'
const variants = process.env.CLONE_VARIANTS || '/tmp/lingora-real-speech'
const modelId = process.env.CLONE_MODEL || 'qwen3-tts-base-0.6b-q8'
const backend = process.platform === 'darwin' ? 'metal' : 'cpu'
await mkdir(output, { recursive: true })
const manager = new LocalModelManager({ root: join(directory, 'data/models'), statePath: join(directory, 'state/local-models.json') })
const runtimes = new AudioCppRuntimeManager({ root: join(directory, 'data/models/runtimes') })
const supervisor = new AudioCppEngineSupervisor({ stateDirectory: join(output, 'worker-state') })
const starts = []
const start = supervisor.start.bind(supervisor)
supervisor.start = async selection => { const result = await start(selection); starts.push({ reused: result.reused, at: new Date().toISOString() }); return result }
const runtime = new LocalAudioCppRuntime({
  manager,
  supervisor,
  inspectRuntime: selected => runtimes.inspect(selected),
  runtimePath: async selected => {
    const installed = await runtimes.inspect(selected)
    if (installed.status !== 'configured') throw Object.assign(new Error(installed.detail), { code: installed.code })
    return installed
  },
  backend, outputDirectory: join(output, 'worker-output'),
})
const transcription = createLocalDictation({ env: { ...process.env, DICTATION_ASR_PROVIDER: 'omni', HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
const zhRef = '欢迎大家来体验达摩院推出的语音识别模型。'
const enRef = 'And so my fellow Americans ask not what your country can do for you ask what you can do for your country.'
const baseline = '今天下午三点，我们一起测试本地语音克隆。'
const cases = [
  { name: 'zh-baseline-before', label: '中文短句 · 测试前', text: baseline },
  { name: 'zh-long', label: '中文长段', text: '大家好，今天我们来测试本地语音系统在长段落中的表现。首先，请打开桌面上的会议记录，确认明天下午三点开始讨论。接着，我们会依次核对参与人员、项目进度和需要解决的问题。如果你在中途改变了安排，也不用着急，告诉我新的时间和地点就可以。最后，我会把确认后的事项整理清楚，提醒大家按时参加。希望这段声音从开头到结尾，都能保持清晰、自然和稳定。' },
  { name: 'en-long', language: 'en', label: '英文长段', text: 'Good morning, everyone. Today we are checking whether a local voice system can keep a clear and steady voice throughout a longer message. Please open the meeting notes and confirm that our discussion starts tomorrow afternoon at three. We will review the schedule, discuss the remaining questions, and agree on the next steps. If your plans change, tell me the new time and location. I will update the notes and make sure everyone has the same information before the meeting begins.' },
  { name: 'zh-turn-1', label: '连续合成 · 第一句', text: '很高兴为你介绍这两款车。你更看重日常通勤的成本，还是周末长途出行的便利？' },
  { name: 'zh-turn-2', label: '连续合成 · 第二句', text: '明白，你现在更倾向于混合动力车型，而且家里暂时不能安装充电桩。我们可以先比较油耗和保养费用。' },
  { name: 'zh-turn-3', label: '连续合成 · 第三句', text: '好的，那我们把预算调整到二十万元以内，优先看空间宽敞、适合家庭出行的车型。' },
  { name: 'zh-baseline-after', label: '中文短句 · 切换音色及长段后', text: baseline },
  { name: 'zh-quiet-ref', label: '同一句 · 低音量参考（减小 20 dB）', text: baseline, variant: 'mandarin-quiet.wav' },
  { name: 'zh-noisy-ref', label: '同一句 · 加噪参考', text: baseline, variant: 'mandarin-noise.wav' },
]
const report = { checkedAt: new Date().toISOString(), modelId, realReferenceAudio: true, automaticDownloads: false, generatedAudio: false, explicitEmotionControl: 'not-supported-by-current-base-adapter', acousticConversationMemoryTested: false, starts, cases: [] }
try {
  report.runtime = await runtimes.inspect(backend)
  for (const scenario of cases) {
    const { name, label, text } = scenario
    const referenceText = scenario.language === 'en' ? enRef : zhRef
    const sourceReference = scenario.variant ? join(variants, scenario.variant) : join(samples, `${scenario.language === 'en' ? 'english' : 'mandarin'}-reference.wav`)
    const referenceAudio = join(output, `${name}-reference.wav`)
    await writeFile(referenceAudio, await readFile(sourceReference))
    const entry = { name, label, referenceAudio, referenceText, text, seed: 123 }
    console.log(JSON.stringify({ phase: 'start', name }))
    report.cases.push(entry)
    try {
      const { stdout } = await execute('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels', '-of', 'json', referenceAudio], { timeout: 10000 })
      entry.reference = JSON.parse(stdout)
      entry.referenceSha256 = createHash('sha256').update(await readFile(referenceAudio)).digest('hex')
      const { stdout: pcm } = await execute('ffmpeg', ['-v', 'error', '-i', referenceAudio, '-f', 'f32le', '-ac', '1', '-ar', '16000', 'pipe:1'], { timeout: 10000, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })
      const samples = Float32Array.from({ length: pcm.length / 4 }, (_, index) => pcm.readFloatLE(index * 4))
      entry.sampleQuality = inspectCloneSample({ sampleRate: 16000, numberOfChannels: 1, length: samples.length, getChannelData: () => samples })
      if (entry.sampleQuality.status === 'blocked') throw Object.assign(new Error(entry.sampleQuality.messages.join(' ')), { code: 'reference_sample_invalid' })
      const startedAt = performance.now()
      const result = await runtime.synthesize({ modelId, text, referenceAudio, referenceText, includeRawAudio: true, normalizeLoudness: process.env.CLONE_LEVELING !== 'off', options: { max_tokens: name.endsWith('long') ? 1536 : 512, seed: 123 } }, { signal: AbortSignal.timeout(240000) })
      entry.leveling = result.leveling
      if (result.rawAudio) await writeFile(join(output, `${name}-raw.wav`), result.rawAudio)
      entry.synthesisMs = Math.round(performance.now() - startedAt)
      entry.workerReused = starts.at(-1)?.reused
      const path = join(output, `${name}-clone.wav`)
      await writeFile(path, result.audio)
      const { stdout: generated } = await execute('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,sample_rate,channels', '-of', 'json', path], { timeout: 10000 })
      entry.output = JSON.parse(generated)
      entry.duration = Number(entry.output.format.duration)
      entry.realTimeFactor = Number((entry.synthesisMs / (entry.duration * 1000)).toFixed(3))
      entry.outputSha256 = createHash('sha256').update(result.audio).digest('hex')
      const { stdout: decodedOutput } = await execute('ffmpeg', ['-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', 'pipe:1'], { timeout: 10000, encoding: 'buffer', maxBuffer: 16 * 1024 * 1024 })
      const outputSamples = Float32Array.from({ length: decodedOutput.length / 4 }, (_, index) => decodedOutput.readFloatLE(index * 4))
      entry.outputSignal = inspectCloneSample({ sampleRate: Number(entry.output.streams[0].sample_rate), numberOfChannels: 1, length: outputSamples.length, getChannelData: () => outputSamples })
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
    console.log(JSON.stringify({ phase: 'finished', name, status: entry.status, duration: entry.duration, synthesisMs: entry.synthesisMs, contentMatchesInput: entry.contentMatchesInput, heard: entry.transcription?.text }))
    await writeFile(join(output, 'stability.json'), JSON.stringify(report, null, 2) + '\n')
  }
} finally {
  await runtime.close()
  await transcription.close()
  report.outputSignalChecksPassed = report.cases.length === cases.length && report.cases.every(entry => entry.outputSignal?.status === 'checked')
  report.contentChecksPassed = report.cases.length === cases.length && report.cases.every(entry => entry.contentMatchesInput === true)
  report.status = report.cases.length === cases.length && report.cases.every(entry => entry.status === 'generated') ? 'generated-needs-listening-review' : 'incomplete'
  await writeFile(join(output, 'stability.json'), JSON.stringify(report, null, 2) + '\n')
}
console.log(JSON.stringify({ status: report.status, generated: report.cases.filter(c => c.status === 'generated').length, total: cases.length, exactContentMatches: report.cases.filter(c => c.contentMatchesInput).length }))
if (report.status === 'incomplete') process.exitCode = 2
else if (!report.contentChecksPassed) process.exitCode = 3
