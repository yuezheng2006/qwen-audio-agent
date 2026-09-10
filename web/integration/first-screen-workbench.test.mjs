import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { browserFixture, openStudioView } from './browser-fixture.mjs'

test('workbench first screen: populated voice selection editor and generation stay reachable without page scrolling',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage()
 const profiles=Array.from({length:8},(_,index)=>({id:`voice-${index}`,label:`中文旁白音色${index+1}`,provider:'dashscope',status:'ready',remote_voice_id:`remote-${index}`}))
 const submissions=[]
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles,active:{}}}))
 await page.route('**/api/voice/capabilities',r=>r.fulfill({json:{providers:[{id:'dashscope',configured:true,can_narrate:true}]}}))
 await page.route('**/api/voice/narrate',r=>{submissions.push(r.request().postDataJSON());return r.fulfill({json:{audio_base64:'UklGRiYAAABXQVZFZm10IBAAAAABAAEA4F0AAMC7AAACABAAZGF0YQIAAAAAAA=='}})})
 await mkdir('/tmp/lingora-first-screen-qa',{recursive:true})
 const issues=[];const records=[];t.after(()=>writeFile('/tmp/lingora-first-screen-rects.json',JSON.stringify(records,null,2)))
 for(const [width,height] of [[1280,720],[1280,800],[1024,650],[900,600],[768,560]]){
  await page.setViewportSize({width,height});await page.goto(url);await openStudioView(page,'合成');await page.waitForFunction(()=>document.querySelectorAll('.studio-voice-option').length===8)
  const inspect=()=>page.evaluate(()=>{
   const rect=selector=>{const el=document.querySelector(selector),r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width}}
   const nav=document.querySelector('.app-rail'),navRect=nav.getBoundingClientRect();const safeBottom=navRect.top>innerHeight/2?navRect.top:innerHeight
   const scrolling=[document.scrollingElement,...document.querySelectorAll('.voice-studio-drawer,.voice-studio-panel,.studio-workbench')].map(el=>({class:el.className||el.tagName,top:el.scrollTop}))
   const generateButton=document.querySelector('.studio-workbench .studio-generate-button'),buttonRect=generateButton.getBoundingClientRect();const generateUncovered=[[.5,.5],[.1,.2],[.9,.2],[.1,.8],[.9,.8]].every(([x,y])=>{const hit=document.elementFromPoint(buttonRect.left+buttonRect.width*x,buttonRect.top+buttonRect.height*y);return Boolean(hit&&generateButton.contains(hit))})
   return {generateUncovered,editor:rect('.studio-script-editor'),generate:rect('.studio-workbench .studio-generate-button'),firstVoice:rect('.studio-voice-option'),safeBottom,scrolling}
  })
  const before=await inspect();records.push({width,height,before});await page.screenshot({path:`/tmp/lingora-first-screen-qa/initial-${width}x${height}.png`});if(!before.generateUncovered)issues.push({width,height,stage:'initial-hit-test',...before})
  for(const key of ['editor','generate','firstVoice']){const r=before[key];if(!(r.top>=0&&r.bottom<=before.safeBottom+.5&&r.left>=0&&r.right<=width+.5))issues.push({width,height,key,rect:r,safeBottom:before.safeBottom})}
  if(!before.scrolling.every(item=>item.top===0))issues.push({width,height,stage:'initial',scrolling:before.scrolling})
  // DOM focus/fill and click are intentionally performed without Playwright auto-scroll.
  await page.evaluate(()=>document.querySelector('.studio-voice-option').click())
  await page.locator('.studio-script-editor').fill('首屏生成验收文稿')
  assert.equal(await page.locator('.studio-workbench .studio-generate-button').isEnabled(),true)
  const ready=await inspect();if(!ready.scrolling.every(item=>item.top===0)||ready.generate.bottom>ready.safeBottom+.5)issues.push({width,height,stage:'filled',...ready})
  await page.evaluate(()=>document.querySelector('.studio-workbench .studio-generate-button').click())
  await page.waitForFunction(()=>document.querySelectorAll('.studio-history-item').length===1)
  const after=await inspect();records.at(-1).after=after;await page.screenshot({path:`/tmp/lingora-first-screen-qa/workbench-${width}x${height}.png`});if(after.generate.bottom>after.safeBottom+.5||!after.generateUncovered)issues.push({width,height,stage:'completed',...after})
 }
 await writeFile('/tmp/lingora-first-screen-rects.json',JSON.stringify(records,null,2))
 assert.deepEqual(issues,[])
 assert.equal(submissions.length,5);for(const body of submissions){assert.equal(body.profile_id,'voice-0');assert.equal(body.text,'首屏生成验收文稿')}
})
