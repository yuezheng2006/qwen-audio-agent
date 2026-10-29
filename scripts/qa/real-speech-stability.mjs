#!/usr/bin/env node
// Opt-in, local model integration test. Downloads nothing; requires supplied public samples.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { homedir } from 'node:os'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { createDefaultMediaRuntime } from '../../server/src/media/media-runtime.mjs'
import { createMediaOrchestrator } from '../../server/src/media/media-orchestrator.mjs'
import { registerMediaRoutes } from '../../server/src/app/media-routes.mjs'
import { createLocalDictation } from '../../server/src/media/local-dictation.mjs'
const run = promisify(execFile)
const samples = resolve(process.env.SPEECH_SAMPLES || '/tmp/lingora-real-speech')
const destination = resolve(process.env.SPEECH_REPORT || 'output/qa/2026-10-13/real-speech')
const state = join(samples, 'gateway-state')
const modelRoot = join(homedir(), '.cache/huggingface/hub/models--mlx-community--whisper-tiny/snapshots')
const model = join(modelRoot, (await readdir(modelRoot))[0])

if (process.argv.includes('--server')) {
  const { default: express } = await import('express')
  const app = express()
  app.use(express.json()); app.use(express.raw({ type: 'application/octet-stream', limit: '32mb' }))
  // Test-owned identity injection; production authentication is not under test here.
  app.use((req, _res, next) => { req.identity = { ownerId: req.headers['x-test-owner'] || 'alice' }; next() })
  const runtime = createDefaultMediaRuntime({ config: { cascade: { stt: { provider: 'mlx-whisper' }, tts: {}, llm: {} } }, runCommand: async (command, args, options) => {
    if (command.includes('mlx_whisper')) console.log(JSON.stringify({ event: 'asr-start' }))
    return run(command, args, { ...options, env: { ...process.env, HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' } })
  } })
  const routes = registerMediaRoutes(app, { mediaDirectory: join(state, 'assets'), outputDirectory: join(state, 'output'), mediaOrchestrator: createMediaOrchestrator(runtime) })
  await routes.ready
  const server = app.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: server.address().port })))
  process.on('SIGTERM', async () => { await routes.close(); server.close(() => process.exit(0)) })
} else {
  await mkdir(destination, { recursive: true })
  const report = { date: new Date().toISOString(), model, samples: JSON.parse(await readFile(join(samples, 'samples.json'), 'utf8')), tests: [], caveats: ['Small fixed public samples, not a benchmark.', 'FunASR Mandarin sample is upstream-provided; human versus synthetic provenance is not independently established.', 'JFK is recorded human speech.', 'No cloud inference or microphone/echo-path validation.'] }
  const save = () => writeFile(join(destination, 'report.json'), JSON.stringify(report, null, 2)+'\n')
  async function test(name, action) {
    const start = performance.now()
    try { const details = await action(); report.tests.push({ name, passed: true, elapsedMs: Math.round(performance.now()-start), ...details }); console.log(`PASS ${name}`) }
    catch (error) { report.tests.push({ name, passed: false, elapsedMs: Math.round(performance.now()-start), error: error.stack }); console.log(`FAIL ${name}: ${error.message}`) }
    await save()
  }
  let child, base, asrStarts = 0
  async function startServer() {
    child = spawn(process.execPath, [new URL(import.meta.url).pathname, '--server'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    child.stderr.on('data', data => { void writeFile(join(destination, 'server-stderr.log'), data, { flag: 'a' }) })
    await new Promise((resolveReady, reject) => {
      let buffer = ''; const timeout = setTimeout(() => reject(new Error('Gateway startup timeout')), 20000)
      child.once('error', reject)
      child.stdout.on('data', data => {
        buffer += data
        let end
        while ((end = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0,end); buffer = buffer.slice(end+1)
          try { const value = JSON.parse(line); if (value.event === 'asr-start') asrStarts++; if (value.port) { base = `http://127.0.0.1:${value.port}`; clearTimeout(timeout); resolveReady() } } catch {}
        }
      })
    })
  }
  async function stop(signal = 'SIGTERM') { if (!child || child.exitCode !== null) return; const exited = once(child, 'exit'); child.kill(signal); await exited; child = null }
  async function request(path, { owner = 'alice', ...options } = {}) {
    const response = await fetch(base+path, { ...options, headers: { ...options.headers, 'x-test-owner': owner }, signal: AbortSignal.timeout(10000) })
    const body = await response.json(); return { status: response.status, ...body }
  }
  async function submit(file, language = 'zh', owner = 'alice') {
    const asset = await request('/api/media/assets', { owner, method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-media-filename': file }, body: await readFile(join(samples,file)) })
    assert.equal(asset.status, 'ok')
    const created = await request('/api/media/jobs', { owner, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'transcribe', source_ref: asset.source_ref, filename: file, source_language: language, transcription_options: { provider: 'mlx-whisper', model } }) })
    assert.ok(created.job?.id); return created.job.id
  }
  async function finished(id) {
    const deadline = Date.now()+180000
    while (Date.now()<deadline) { const result = await request(`/api/media/jobs/${id}`); if (['completed','failed','cancelled'].includes(result.job?.status)) return result.job; await new Promise(resolve => setTimeout(resolve,150)) }
    throw new Error('Inference timeout')
  }
  const text = job => (job.transcript?.segments || []).map(segment => segment.text).join(' ')
  const reference = 'and so my fellow americans ask not what your country can do for you ask what you can do for your country'
  const words = value => value.toLowerCase().replace(/[^a-z ]/g,' ').split(/\s+/).filter(Boolean)
  function wer(value) { const a=words(reference),b=words(value);let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));row=next}return row[b.length]/a.length }
  async function waitForAsr(before, id) {
    const deadline = Date.now()+30000
    while (asrStarts===before) {
      if (Date.now()>deadline) throw new Error('ASR did not start')
      const result=await request(`/api/media/jobs/${id}`)
      if(result.job?.status==='failed')throw new Error(result.job.error)
      await new Promise(resolve=>setTimeout(resolve,20))
    }
  }
  let completedId, completedText
  try {
    await run('ffmpeg',['-v','error','-y','-i',join(samples,'mandarin.wav'),'-ar','48000','-ac','2',join(samples,'mandarin-stereo.mp3')])
    await run('ffmpeg',['-v','error','-y','-i',join(samples,'mandarin.wav'),'-af','volume=0.1',join(samples,'mandarin-quiet.wav')])
    await run('ffmpeg',['-v','error','-y','-i',join(samples,'mandarin.wav'),'-f','lavfi','-i','anoisesrc=color=white:amplitude=0.02:seed=42:sample_rate=16000','-filter_complex','[0:a][1:a]amix=inputs=2:duration=first:normalize=0','-ar','16000',join(samples,'mandarin-noise.wav')])
    await run('ffmpeg',['-v','error','-y','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','3',join(samples,'silence.wav')])
    await run('ffmpeg',['-v','error','-y','-stream_loop','3','-i',join(samples,'english.wav'),join(samples,'long.wav')])
    await startServer()
    for (const [file, language] of [['english.wav','en'],['mandarin.wav','zh'],['mandarin-stereo.mp3','zh'],['mandarin-quiet.wav','zh'],['mandarin-noise.wav','zh']]) {
      await test(`real HTTP upload → FFmpeg → MLX Whisper: ${file}`, async () => {
        const id=await submit(file,language); const job=await finished(id); assert.equal(job.status,'completed',job.error); assert.ok(text(job).length)
        for(const segment of job.transcript.segments) assert.ok(segment.endMs>segment.startMs && segment.startMs>=0)
        if(file==='english.wav'){completedId=id;completedText=text(job)}
        return { jobId:id, text:text(job), segments:job.transcript.segments, ...(language==='en'?{wer:wer(text(job)), reference}: {}) }
      })
    }
    await test('completed real transcript survives process restart; no automatic ASR; ownership isolation', async () => {
      assert.ok(completedId); await stop(); const before=asrStarts; await startServer()
      const result=await request(`/api/media/jobs/${completedId}`); assert.equal(text(result.job),completedText)
      const hidden=await request(`/api/media/jobs/${completedId}`,{owner:'bob'}); assert.equal(hidden.status,404)
      const list=await request('/api/media/jobs?mode=transcribe');assert.ok(list.jobs.some(j=>j.id===completedId));assert.equal(asrStarts,before)
      return { jobId:completedId, text:text(result.job), asrResubmissions:asrStarts-before }
    })
    await test('cancel real running ASR and run a new real job', async () => {
      const before=asrStarts,id=await submit('long.wav','en'); await waitForAsr(before,id)
      const cancel=await request(`/api/media/jobs/${id}/cancel`,{method:'POST'});assert.equal(cancel.job.status,'cancelled')
      const retry=await finished(await submit('mandarin.wav','zh'));assert.equal(retry.status,'completed',retry.error)
      const old=await request(`/api/media/jobs/${id}`);assert.equal(old.job.status,'cancelled');return { cancelledId:id, retryText:text(retry) }
    })
    await test('SIGKILL during real ASR → interrupted on restart, no replay', async () => {
      const before=asrStarts,id=await submit('long.wav','en');await waitForAsr(before,id)
      await stop('SIGKILL');const count=asrStarts;await startServer();const result=await request(`/api/media/jobs/${id}`)
      assert.equal(result.job.errorCode,'media_job_interrupted');assert.equal(asrStarts,count);return { jobId:id, status:result.job.status, asrResubmissions:asrStarts-count }
    })
    await test('invalid audio fails through real FFprobe', async () => {
      await writeFile(join(samples,'broken.wav'),'not an audio file');const job=await finished(await submit('broken.wav'));assert.equal(job.status,'failed');return { phase:job.currentPhase,error:job.error }
    })
    await test('silence must not invent speech', async () => { const job=await finished(await submit('silence.wav'));const value=text(job);assert.equal(value,'');return {status:job.status,error:job.error,text:value} })
    await stop()
    const dictation=createLocalDictation({env:{...process.env,DICTATION_ASR_PROVIDER:'omni'}})
    try {
      report.nativeStatus=await dictation.status();await save()
      for(const file of ['mandarin.wav','mandarin-noise.wav','mandarin-quiet.wav','english.wav','silence.wav']) await test(`native Omni actual inference: ${file}`,async()=>{
        if(file==='silence.wav') {
          await assert.rejects(dictation.transcribe({bytes:await readFile(join(samples,file)),filename:file,mode:'raw'}), /录音没有声音/)
          return { silenceRejectedBeforeInference:true }
        }
        const result=await dictation.transcribe({bytes:await readFile(join(samples,file)),filename:file,mode:'raw'})
        if(file==='silence.wav')assert.equal(result.text,'','Silence hallucination')
        else assert.ok(result.text)
        return result
      })
    } finally { await dictation.close() }
  } finally { await stop();report.finishedAt=new Date().toISOString();await save() }
  if(report.tests.some(t=>!t.passed))process.exitCode=1
}
