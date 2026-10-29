import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture, openStudioView } from './browser-fixture.mjs'

test('populated workbench: voice rows preserve hierarchy and exclusive local selection at every screen width',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}})
 const profiles=['清朗中文旁白','温暖故事讲述','沉稳新闻播报','明亮青年声音','轻柔睡前朗读','自然访谈声音','适合长篇历史文化纪录片叙述的温和中文声音'].map((label,index)=>({id:`voice-${index}`,label,provider:'dashscope',remote_voice_id:`remote-${index}`,status:'ready'}))
 const writes=[];page.on('request',request=>{if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(request.url())})
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={invoke:async command=>{
  if(command==='environment_status')return {runtimeReady:true,localSpeech:true,services:{DASHSCOPE_API_KEY:true},agent:{protocol:'none',executables:{}}}
  if(command==='client_info')return {client:'tauri'}
  if(command==='gateway_health')return {reachable:true}
  if(command==='gateway_start')return {ok:true}
  return null
 }}})
 const api=async route=>{const path=new URL(route.request().url()).pathname
  if(path==='/api/health')return route.fulfill({json:{ok:true,realtimeProvider:'cascade',backend:{kind:'none',status:'ready',ok:true},realtimeProviders:[]}})
  if(path==='/api/voice/profiles')return route.fulfill({json:{profiles,active:{}}})
  if(path==='/api/voice/capabilities')return route.fulfill({json:{providers:[{id:'dashscope',can_narrate:true,configured:true}]}})
  return route.fulfill({status:503,json:{error:'isolated unconfigured API'}})
 }
 await page.route('**/api/**',api)
 await page.goto(url);await openStudioView(page,'合成');await page.waitForFunction(()=>document.querySelectorAll('.podcast-stage > :not([hidden]) .studio-voice-option').length===7)
 const stage=page.locator('.podcast-stage > :not([hidden])')
 const rows=stage.locator('.studio-voice-option');assert.equal(await rows.count(),7)
 await mkdir('/tmp/lingora-populated-workbench-qa',{recursive:true})
 for(const width of [320,375,414,768,1280]){
  await page.setViewportSize({width,height:900})
  const measurements=await rows.evaluateAll(elements=>elements.map(el=>{const row=el.getBoundingClientRect(),strong=el.querySelector('strong').getBoundingClientRect();const decorations=[...el.querySelectorAll('.studio-voice-avatar,svg')].map(node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}});return {label:el.querySelector('strong').textContent,height:row.height,textContained:strong.left>=row.left&&strong.right<=row.right+.5&&strong.bottom<=row.bottom+.5,decorationsContained:decorations.every(r=>r.left>=row.left-.5&&r.right<=row.right+.5&&r.top>=row.top-.5&&r.bottom<=row.bottom+.5)}}))
  for(const row of measurements){assert.ok(row.height>=64,`${width} ${row.label} height ${row.height}`);assert.equal(row.textContained,true,`${width} ${row.label} text outside row`);assert.equal(row.decorationsContained,true,`${width} ${row.label} avatar/check outside row`)}
  assert.equal(await stage.locator('.studio-workbench').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
  await rows.nth(2).click()
  assert.equal(await stage.locator('.studio-voice-option[aria-pressed=true]').count(),1);assert.equal(await rows.nth(2).getAttribute('aria-pressed'),'true')
  assert.doesNotMatch(await stage.locator('.studio-workbench').innerText(),/dashscope/i)
  await page.getByRole('textbox',{name:'文稿',exact:true}).fill('这是一段用于检查布局的文稿，不会提交生成。');assert.equal(await page.getByRole('button',{name:'生成音频',exact:true}).isEnabled(),true)
  await page.locator('.voice-studio-panel').evaluate(el=>el.scrollTop=0)
  if([768,1280].includes(width))await page.screenshot({path:`/tmp/lingora-populated-workbench-qa/workbench-${width}.png`})
 }
 await page.setViewportSize({width:390,height:900});await page.locator('.voice-studio-panel').evaluate(el=>el.scrollTop=0);await page.screenshot({path:'/tmp/lingora-populated-workbench-qa/workbench-390.png'})
 await page.setViewportSize({width:1280,height:800})
 await page.getByRole('button',{name:'更多合成选项',exact:true}).click()
 const extra=page.getByLabel('补充描述')
 await extra.waitFor()
 const extraLayout=await page.evaluate(()=>{
  const input=document.querySelector('.studio-tts-extra-popover input')
  const caption=document.querySelector('.studio-tts-extra-popover span')
  if(!input||!caption)return {missing:true}
  const ir=input.getBoundingClientRect()
  const cr=caption.getBoundingClientRect()
  const overlap=!(ir.right<=cr.left||ir.left>=cr.right||ir.bottom<=cr.top||ir.top>=cr.bottom)
  return {missing:false,stacked:ir.top>=cr.bottom-0.5,overlap,inputHeight:ir.height,inputWidth:ir.width}
 })
 assert.equal(extraLayout.missing,false)
 assert.equal(extraLayout.overlap,false)
 assert.equal(extraLayout.stacked,true)
 assert.ok(extraLayout.inputHeight>=36,`extra input height ${extraLayout.inputHeight}`)
 assert.ok(extraLayout.inputWidth>=160,`extra input width ${extraLayout.inputWidth}`)
 await extra.fill('更沙哑一点')
 assert.equal(await extra.inputValue(),'更沙哑一点')
 assert.deepEqual(writes,[])
})
