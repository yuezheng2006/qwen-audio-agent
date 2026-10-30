import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'

async function harness(t) {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({viewport:{width:390,height:800}})
  await page.route('**/api/singing/projects', r => r.fulfill({ json: r.request().method() === 'POST' ? { project: { id: 'project-1', draft: r.request().postDataJSON() || {} } } : { projects: [] } }))
  await page.route('**/singing-harness', r => r.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#111;color:#ddd;font-family:Arial}</style><div id="root"></div><script type="module" src="/singing-harness.js"></script>'}))
  await page.route('**/singing-harness.js', r => r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;const {default:Panel}=await import('/src/SingingPanel.jsx');function App(){const [open,setOpen]=React.useState(true);return React.createElement(React.Fragment,null,React.createElement('button',{onClick:()=>setOpen(v=>!v)},'切换工作区'),React.createElement(Panel,{open}))}ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));`}))
  await page.goto(url)
  return {page,open:()=>page.goto(url+'/singing-harness')}
}

test('singing: real capability gates submission, drafts persist and generated media downloads without changing voice defaults',{timeout:90000},async t=>{
  const {page,open}=await harness(t)
  let configured=false; const writes=[]; let job={id:'song-1',status:'queued',mode:'generate'}
  await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[{id:'ace-step',mode:'generate',configured,available:false,reason:'尚未配置 ACE-Step 服务'},{id:'seed-vc',mode:'convert',configured:true,available:false}]}}))
  await page.route('**/api/singing/jobs*',r=>{if(r.request().method()!=='POST')return r.fulfill({json:{jobs:[]}});writes.push(r.request().postDataJSON());return r.fulfill({json:{job}})})
  await page.route('**/api/singing/jobs/song-1',r=>r.fulfill({json:{job}}))
  const wav=Buffer.alloc(46);wav.write('RIFF');wav.writeUInt32LE(38,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2,40)
  await page.route('**/api/singing/jobs/song-1/output*',r=>r.fulfill({contentType:'audio/wav',body:wav}))
  await open();await page.getByText('高级 · 本地引擎',{exact:true}).click();await page.getByRole('button',{name:'ACE-Step 歌曲',exact:true}).click();await page.getByText('尚未配置 ACE-Step 服务').waitFor();assert.equal(await page.getByRole('button',{name:'开始创作歌曲'}).isDisabled(),true)
  await page.getByLabel('歌曲歌词').fill('窗外的风轻轻唱');await page.getByLabel('歌曲风格').fill('中文民谣')
  await page.getByRole('button',{name:'歌声音色转换',exact:true}).click();await page.getByRole('button',{name:'ACE-Step 歌曲',exact:true}).click();assert.equal(await page.getByLabel('歌曲歌词').inputValue(),'窗外的风轻轻唱')
  await page.getByRole('button',{name:'切换工作区'}).click();await page.getByRole('button',{name:'切换工作区'}).click();assert.equal(await page.getByLabel('歌曲风格').inputValue(),'中文民谣');assert.equal(writes.length,0)
  configured=true;await page.getByRole('button',{name:'切换工作区'}).click();await page.getByRole('button',{name:'切换工作区'}).click();await page.getByRole('button',{name:'ACE-Step 歌曲',exact:true}).click();await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='开始创作歌曲').disabled)
  await page.getByRole('button',{name:'开始创作歌曲'}).click();await page.getByText('排队中',{exact:true}).waitFor();assert.deepEqual(writes,[{mode:'generate',provider:'ace-step',prompt:'中文民谣',lyrics:'窗外的风轻轻唱',instrumental:false,duration:30,project_id:'project-1'}])
  job={...job,status:'completed'};await page.getByText('歌曲已完成',{exact:true}).waitFor()
  const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'下载歌曲'}).click();const download=await downloadPromise;const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.equal(Buffer.concat(chunks).subarray(0,4).toString(),'RIFF')
  await mkdir('/tmp/lingora-singing-qa',{recursive:true});for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:700});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);if(width===320||width===1280)await page.screenshot({path:`/tmp/lingora-singing-qa/singing-${width}.png`,fullPage:true})}
})

test('singing: conversion uploads explicit source and reference, cancellation and failure preserve retryable drafts',{timeout:90000},async t=>{
  const {page,open}=await harness(t);const assets=[];const submissions=[];let job={id:'convert-1',status:'running',mode:'convert'};let fail=false
  await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[{id:'seed-vc',mode:'convert',configured:true,available:false}]}}))
  await page.route('**/api/singing/assets',r=>{assets.push(r.request().headers()['x-media-filename']);return r.fulfill({json:{asset_id:`asset-${assets.length}`}})})
  await page.route('**/api/singing/jobs*',r=>{if(r.request().method()!=='POST')return r.fulfill({json:{jobs:[]}});submissions.push(r.request().postDataJSON());return r.fulfill(fail?{status:503,json:{message:'转换引擎尚未启动'}}:{json:{job}})})
  await page.route('**/api/singing/jobs/convert-1',r=>r.fulfill({json:{job}}))
  await page.route('**/api/singing/jobs/convert-1/cancel',r=>{job={...job,status:'cancelled'};return r.fulfill({json:{job}})})
  await open();await page.getByText('高级 · 本地引擎',{exact:true}).click();await page.getByRole('button',{name:'歌声音色转换',exact:true}).click()
  await page.getByLabel('源演唱文件').setInputFiles({name:'song.wav',mimeType:'audio/wav',buffer:Buffer.from('source')});await page.getByLabel('参考声音文件').setInputFiles({name:'reference.wav',mimeType:'audio/wav',buffer:Buffer.from('reference')});assert.equal(assets.length,0)
  await page.getByRole('button',{name:'开始转换歌声'}).click();await page.getByText('正在处理歌曲',{exact:true}).waitFor();assert.deepEqual(submissions[0],{mode:'convert',provider:'seed-vc',source_asset_id:'asset-1',reference_asset_id:'asset-2',semitone_shift:0})
  await page.getByRole('button',{name:'取消任务'}).click();await page.getByText('任务已取消。草稿保留，可重新提交。').waitFor();fail=true
  await page.getByRole('button',{name:'开始转换歌声'}).click();await page.getByRole('alert').filter({hasText:'转换引擎尚未启动'}).waitFor();assert.equal(await page.getByText('song.wav',{exact:true}).count(),1);assert.equal(await page.getByRole('button',{name:'开始转换歌声'}).isEnabled(),true)
})

test('singing online: provider selection submits explicitly without local duration and preserves every downloadable result',{timeout:90000},async t=>{
 const {page,open}=await harness(t);const submissions=[];let job={id:'online-1',provider:'mureka',mode:'generate',status:'queued'}
 await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[{id:'minimax-music',mode:'generate',configured:true,reason:'需开通音乐生成权限'},{id:'mureka',mode:'generate',configured:true,reason:'按生成首数计费'},{id:'ace-step',mode:'generate',configured:true}]}}))
 await page.route('**/api/singing/jobs*',r=>{if(r.request().method()!=='POST')return r.fulfill({json:{jobs:[]}});submissions.push(r.request().postDataJSON());return r.fulfill({json:{job}})})
 await page.route('**/api/singing/jobs/online-1',r=>r.fulfill({json:{job}}))
 await page.route('**/api/singing/jobs/online-1/output*',r=>r.fulfill({contentType:'audio/mpeg',body:Buffer.from('ID3-test-song')}))
 await open();await page.getByRole('button',{name:'MiniMax Music',exact:true}).waitFor();await page.getByText('需开通音乐生成权限',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'MiniMax Music',exact:true}).getAttribute('aria-pressed'),'true');assert.equal(await page.getByLabel('歌曲时长').count(),0);assert.equal(await page.getByRole('button',{name:'ACE-Step 歌曲',exact:true}).isVisible(),false)
 await page.getByLabel('歌曲歌词').fill('清晨的风带着歌声');await page.getByLabel('歌曲风格').fill('轻快中文流行');await page.getByRole('button',{name:'Mureka',exact:true}).click();await page.getByText('按生成首数计费',{exact:true}).waitFor();assert.equal(submissions.length,0)
 await page.getByRole('button',{name:'开始创作歌曲'}).click();await page.getByText('排队中',{exact:true}).waitFor();assert.deepEqual(submissions,[{provider:'mureka',mode:'generate',lyrics:'清晨的风带着歌声',prompt:'轻快中文流行',instrumental:false,project_id:'project-1'}])
 job={...job,status:'completed',outputs:[{title:'第一版',ext:'mp3',output_url:'/api/singing/jobs/online-1/output?index=0'},{title:'第二版',ext:'mp3',output_url:'/api/singing/jobs/online-1/output?index=1'}]};await page.getByText('歌曲已完成',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'试听歌曲 1',exact:true}).count(),1);assert.equal(await page.getByRole('button',{name:'试听歌曲 2',exact:true}).count(),1)
 for(const index of [1,2]){const pending=page.waitForEvent('download');await page.getByRole('button',{name:`下载歌曲 ${index}`,exact:true}).click();const download=await pending;assert.equal(download.suggestedFilename(),`歌曲-online-1-${index}.mp3`)}
 await mkdir('/tmp/lingora-singing-online-qa',{recursive:true});await page.setViewportSize({width:1280,height:800});await page.screenshot({path:'/tmp/lingora-singing-online-qa/online-1280.png',fullPage:true});await page.setViewportSize({width:320,height:700});await page.screenshot({path:'/tmp/lingora-singing-online-qa/online-320.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 await page.getByRole('button',{name:'MiniMax Music',exact:true}).click();await page.getByText('结果来源：Mureka',{exact:true}).waitFor();assert.equal(await page.getByLabel('歌曲歌词').inputValue(),'清晨的风带着歌声');assert.equal(submissions.length,1);job={id:'online-1',provider:'minimax-music',mode:'generate',status:'queued'};await page.getByRole('button',{name:'开始创作歌曲'}).click();await page.getByText('排队中',{exact:true}).waitFor();assert.equal(submissions[1].provider,'minimax-music');assert.equal('duration' in submissions[1],false)
})

test('singing recovery: completed song remains downloadable after a failed replacement request',{timeout:60000},async t=>{
 const {page,open}=await harness(t);let fail=false;const downloaded=[]
 await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[{id:'minimax-music',mode:'generate',configured:true}]}}))
 await page.route('**/api/singing/jobs*',r=>{if(r.request().method()!=='POST')return r.fulfill({json:{jobs:[]}});return r.fulfill(fail?{status:503,json:{error:'新任务提交失败'}}:{json:{job:{id:'retained-song',provider:'minimax-music',mode:'generate',status:'completed',outputs:[{ext:'mp3',output_url:'/api/singing/jobs/retained-song/output?index=0'}]}}})})
 await page.route('**/api/singing/jobs/retained-song/output*',r=>{downloaded.push(r.request().url());return r.fulfill({contentType:'audio/mpeg',body:Buffer.from('ID3-retained')})})
 await open();await page.getByLabel('歌曲歌词').fill('保留完成的歌曲');await page.getByLabel('歌曲风格').fill('中文流行');await page.getByRole('button',{name:'开始创作歌曲',exact:true}).click();await page.getByText('歌曲已完成',{exact:true}).waitFor();fail=true
 await page.getByLabel('歌曲歌词').fill('新歌词草稿');await page.getByRole('button',{name:'开始创作歌曲',exact:true}).click();await page.getByRole('alert').filter({hasText:'新任务提交失败'}).waitFor();await page.getByText('上次已完成的歌曲（保留供试听与下载）',{exact:true}).waitFor()
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'下载歌曲',exact:true}).click();assert.equal((await pending).suggestedFilename(),'歌曲-retained-song.mp3');assert.equal(downloaded.length,1);assert.equal(await page.getByLabel('歌曲歌词').inputValue(),'新歌词草稿')
})
