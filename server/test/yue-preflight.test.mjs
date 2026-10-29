import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { once } from 'node:events'
import { evaluateYueResources, inspectYue } from '../src/singing/yue-preflight.mjs'
import { registerSingingRoutes } from '../src/singing/routes.mjs'
const normal = {system:'Darwin', machine:'arm64', macos:'26.4.1', chip:'Apple M5 Pro', metal:true, total:48*1024**3, available:12*1024**3, pressure:1, ac:true}
test('preflight distinguishes adequate hardware from transient pressure and unknown signals', () => {
 assert.ok(evaluateYueResources(normal).every(c=>c.status==='pass'))
 const checks=evaluateYueResources({...normal,pressure:2})
 assert.deepEqual(checks.filter(c=>c.status==='blocked').map(c=>c.id),['memory-pressure'])
 for(const resource of [{pressure:null},{available:1024},{ac:false},{machine:'x86_64'},{macos:'15.7'},{total:16*1024**3}])assert.ok(evaluateYueResources({...normal,...resource}).some(c=>c.status==='blocked'))
})
test('preflight checks files and lightweight probes without invoking generation or downloading', async t => {
 const root=await mkdtemp(join(tmpdir(),'yue-preflight-'));t.after(()=>rm(root,{recursive:true,force:true}))
 const config={yuePython:process.execPath,yueModel:join(root,'model'),yueVae:join(root,'vae')}
 await mkdir(config.yueModel);await mkdir(config.yueVae)
 for(const file of ['config.json','conversion.json','ar-8bit.safetensors','nar-bf16.safetensors','qwen.tiktoken'])await writeFile(join(config.yueModel,file),'fixture')
 for(const file of ['config.json','model.safetensors'])await writeFile(join(config.yueVae,file),'fixture')
 const calls=[]
 const run=async(binary,args)=>{calls.push(args);return {stdout:binary===process.execPath?JSON.stringify({...normal,version:'fixture'}):'ffmpeg'}}
 assert.equal((await inspectYue(config,{run})).ready,true)
 assert.equal(calls[0][0],'-c');assert.ok(!calls.flat().includes('generate'));assert.ok(!calls[0][1].includes('from_pretrained'))
 await rm(join(config.yueVae,'model.safetensors'))
 assert.equal((await inspectYue(config,{run})).checks.find(c=>c.id==='yueVae').status,'blocked')
 assert.equal((await inspectYue(config,{run:async()=>{throw Error('unavailable')}})).ready,false)
})
test('blocked preflight returns before creating any task or calling generation', async t => {
 const directory=await mkdtemp(join(tmpdir(),'yue-route-preflight-'))
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.identity={ownerId:'test'};next()})
 let calls=0
 const runtime=registerSingingRoutes(app,{directory,readCapabilities:async()=>({providers:[{id:'yue-mlx',configured:true,preflight:{ready:false,checks:[{id:'memory-pressure',status:'blocked'}]}}]}),yue:async()=>{calls++;throw Error('must not run')}})
 const server=app.listen(0,'127.0.0.1');await once(server,'listening')
 t.after(async()=>{await runtime.close();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(directory,{recursive:true,force:true})})
 const base=`http://127.0.0.1:${server.address().port}/api/singing`
 const response=await fetch(base+'/jobs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'generate',provider:'yue-mlx'})})
 assert.equal(response.status,409);assert.equal((await response.json()).preflight.ready,false)
 assert.deepEqual((await fetch(base+'/jobs').then(r=>r.json())).jobs,[]);assert.equal(calls,0)
})
