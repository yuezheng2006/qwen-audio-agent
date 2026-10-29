import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateYue, yueConfigured } from '../src/singing/yue.mjs'

test('YuE adapter preserves lyrics, runs offline, rejects truncated output and releases its slot', async t => {
 const root=await mkdtemp(join(tmpdir(),'yue-provider-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const config={yuePython:process.execPath,yueModel:join(root,'model'),yueVae:join(root,'vae')}
 await mkdir(config.yueModel);await mkdir(config.yueVae)
 for(const file of ['config.json','ar-8bit.safetensors','nar-bf16.safetensors','qwen.tiktoken'])await writeFile(join(config.yueModel,file),'fixture')
 await writeFile(join(config.yueVae,'config.json'),'{}')
 assert.equal(await yueConfigured(config),true)
 let truncated=true;let request
 const run=async(binary,args,options)=>{
  if(binary===process.execPath){
   assert.ok(args.includes('--offline'));assert.ok(args.includes('--require-ac'));assert.equal(options.env.MLX_ENABLE_TF32,'0')
   request=JSON.parse(await readFile(args[3],'utf8'))
   const output=args.at(-1);await mkdir(output,{recursive:true});await writeFile(join(output,'result.json'),JSON.stringify({truncated:{abc:false,semantic:truncated}}))
  } else {const bytes=Buffer.alloc(44);bytes.write('RIFF');bytes.write('WAVE',8);await writeFile(args.at(-1),bytes)}
 }
 const input={prompt:'soft piano',lyrics:'[Verse]\n原始歌词'}
 await assert.rejects(generateYue(config,input,{directory:root,run,preflight:async()=>({ready:true})}),/截短/)
 truncated=false
 assert.equal((await generateYue(config,input,{directory:root,run,preflight:async()=>({ready:true})})).length,44)
 assert.equal(request.lyrics,input.lyrics);assert.equal(request.generation_config.ode_steps,32);assert.equal(request.cot,'off')
 const controller=new AbortController();controller.abort()
 await assert.rejects(generateYue(config,input,{directory:root,run,preflight:async()=>({ready:true}),signal:controller.signal}),{name:'AbortError'})
})
