import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SileroVad } from '../../server/src/voice/cascade/silero-vad.mjs'
import { inspectCloneSample } from '../../web/src/clone-sample-quality.js'
const run=promisify(execFile), results=[]
for(const name of ['english.wav','mandarin.wav','mandarin-noise.wav','mandarin-quiet.wav','silence.wav']) {
  const {stdout:pcm}=await run('ffmpeg',['-v','error','-i',`/tmp/lingora-real-speech/${name}`,'-f','s16le','-ar','16000','-ac','1','pipe:1'],{encoding:'buffer'})
  const samples=Float32Array.from({length:pcm.length/2},(_,i)=>pcm.readInt16LE(i*2)/32768)
  const events=[]
  const vad=new SileroVad({sampleRate:16000,modelPath:join(homedir(),'.config/qwaudio/data/models/silero-vad/silero_vad.onnx'),minSpeechMs:180,silenceMs:700,maxSpeechMs:0,onSpeechStart:()=>events.push('start'),onSpeechEnd:reason=>events.push(reason)})
  try {
    const input=Buffer.concat([Buffer.alloc(16000),pcm,Buffer.alloc(64000)])
    for(let i=0;i<input.length;i+=640)vad.push(input.subarray(i,i+640))
  } finally {vad.dispose()}
  const quality=inspectCloneSample({sampleRate:16000,length:samples.length,numberOfChannels:1,getChannelData:()=>samples})
  results.push({name,events,quality,passed:name==='silence.wav'?events.length===0&&quality.status==='blocked':events.includes('start')&&events.includes('silence')&&quality.status!=='blocked'})
}
await writeFile('output/qa/2026-10-13/real-speech/signal-report.json',JSON.stringify(results,null,2)+'\n')
console.log(results.map(r=>({name:r.name,events:r.events,quality:r.quality.status,passed:r.passed})))
if(results.some(r=>!r.passed))process.exitCode=1
