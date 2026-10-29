import {loadRuntimeEnvironment} from '../../shared/runtime-environment.mjs';
import {FishAudioSynthesizer} from '../../server/src/voice/cascade/adapters/fish-tts.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
const root=new URL('../../', import.meta.url).pathname;
const env={...process.env};loadRuntimeEnvironment({root,env,generateSecret:false,prepareBackendRuntime:false,readOnly:true});
const cases=[['happy-to-sad','开心转悲伤','[开心，带着笑意] 太好了，我终于买到了回家的车票，本来想着今晚就能见到你，[笑意慢慢消失，声音低下来，悲伤] 可是刚刚才知道，你已经不在那里了。'],['sad-whisper','悲伤的低语','[悲伤地低声耳语，像怕惊醒别人，语速缓慢] 你的杯子还放在桌上，我一直没有收起来。只是有时候，我还是会忘记，你已经不会回来了。'],['excitement','纯粹的兴奋','[非常兴奋，充满喜悦，忍不住笑，语气明亮有活力] 我们成功了！真的成功了！快来看，所有测试都通过了！这一刻我等了好久，今晚一定要好好庆祝！']];
mkdirSync(`${root}/listening/fish-drama3`,{recursive:true});
mkdirSync(`${root}/output/qa/2026-10-14/fish-drama3`,{recursive:true});
const results=[];
for(const [id,title,text] of cases){
 const chunks=[];const start=performance.now();let first=null;let status=null;
 const synth=new FishAudioSynthesizer({tts:{apiKey:env.FISH_API_KEY,voice:env.FISH_REFERENCE_ID,model:'drama-3',sampleRate:24000,fishLatency:'normal'}},{onAudio:b=>{first??=performance.now();chunks.push(b)},fetchImpl:async(url,options)=>{const r=await fetch(url,options);status=r.status;return r}});
 const result={id,title,text,modelRequested:'drama-3',sampleRate:24000,latency:'normal',path:'platform FishAudioSynthesizer, configured Fish reference ID'};
 try{await synth.start();synth.sendText(text);await synth.finish({timeoutMs:90000});const pcm=Buffer.concat(chunks);const duration=pcm.length/48000;const elapsed=(performance.now()-start)/1000;
 const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(24000,24);h.writeUInt32LE(48000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);
 writeFileSync(`${root}/listening/fish-drama3/${id}.wav`,Buffer.concat([h,pcm]));
 let squares=0,peak=0,clipped=0;for(let i=0;i<pcm.length;i+=2){const x=pcm.readInt16LE(i)/32768;squares+=x*x;peak=Math.max(peak,Math.abs(x));if(Math.abs(x)>=.999)clipped++}
 Object.assign(result,{status,ok:true,seconds:duration,requestSeconds:elapsed,firstAudioSeconds:(first-start)/1000,rtf:elapsed/duration,bytes:pcm.length,rmsDb:20*Math.log10(Math.sqrt(squares/(pcm.length/2))),peak,clippedSamples:clipped});
 }catch(e){Object.assign(result,{status,ok:false,error:String(e.message).replaceAll(env.FISH_API_KEY||'NO_KEY','[redacted]')});synth.abort()}
 results.push(result);writeFileSync(`${root}/output/qa/2026-10-14/fish-drama3/results.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(result));if(!result.ok)break;
}
