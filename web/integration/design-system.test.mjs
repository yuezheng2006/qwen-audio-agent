import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { browserFixture, openStudioView, openDemoLibrary } from './browser-fixture.mjs'

const TABS = ['首页','合成','声音库','声音设计','声音克隆','故事','有声读物','转录与字幕','歌曲创作','视频配音','模型与配置']
const WIDTHS = [320,375,414,768,1280]

test('design system: studio home starts by default and all workspaces and dialogs obey responsive control tokens',{timeout:180000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}})
 await page.route('**/api/domain',r=>r.fulfill({json:{documents:[]}}));await page.route('**/api/conversations',r=>r.fulfill({json:{conversations:[]}}))
 await page.route('**/api/studio/readiness',r=>r.fulfill({json:{items:[]}}));await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[]}}))
 await page.goto(url)
 await page.locator('#studio-panel-overview:not([hidden])').waitFor()
 assert.equal(await page.locator('.app-rail').getByRole('button',{name:'首页',exact:true}).getAttribute('aria-current'),'page','startup must show studio home without a navigation click')
 assert.equal(await page.locator('.voice-studio-tabs').isVisible(),false)
 const issues=[];const inventory=[]
 const inspect=async(name,width)=>{
  const result=await page.evaluate(()=>{
   const visible=el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden'
   const roots=[...document.querySelectorAll('.workspace-library,.workspace-settings,.voice-studio-panel,.conversation-canvas,[role=dialog]')].filter(visible)
   const overflow=roots.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>({tag:el.tagName,class:el.className,width:el.clientWidth,scroll:el.scrollWidth,children:[...el.querySelectorAll('*')].filter(child=>visible(child)&&child.getBoundingClientRect().right>el.getBoundingClientRect().right+1).slice(0,12).map(child=>({class:child.className,tag:child.tagName,text:child.textContent?.trim().slice(0,50),right:child.getBoundingClientRect().right}))}))
   const structural='.ui-structural-button,.rail-item,.settings-nav-item,.overview-card,.studio-voice-card,.voice-card,.demo-scenario,.domain-persona-card,.conversation-history-select,.mic-orb,.desktop-orb,.header-mic,.audio-ui-play,.conversation-settings-trigger,.voice-text-btn,[role=tab],[role=option],[role=switch]'
   const primary='.ui-button--primary,.voice-primary-btn,.studio-generate-button,.voice-clone-submit,.composer-attach,.composer-send,.permission-allow,.singing-submit,.client-header .session-action,.header-mic'
   const compact='.ui-button--icon,.voice-icon-btn,.ui-button--sm,.voice-select-btn,.studio-quiet-button,.studio-icon-button,.overview-quiet,.studio-result-actions button,.audio-ui-play'
   const controls=[...document.querySelectorAll('button,input,select,textarea')].filter(visible).map(el=>({minimum:el.tagName==='TEXTAREA'&&!el.closest('.multimodal-composer')?(el.matches('.podcast-topic,.podcast-requirements')?44:el.matches('.studio-script-editor')&&innerWidth<=700?240:96):null,expected:el.tagName==='TEXTAREA'||el.matches(structural)||el.matches('input[type=checkbox],input[type=radio],input[type=range],input[type=file],input[type=hidden],input[type=color]')?null:el.matches(primary)?44:el.matches('.podcast-cast-toggle .ui-toggle-item,.studio-history-tabs .ui-toggle-item')?28:el.matches(compact)?32:36,tag:el.tagName,type:el.type,label:(el.getAttribute('aria-label')||el.textContent||el.name||el.placeholder||'').trim().slice(0,70),class:el.className,role:el.getAttribute('role'),height:Math.round((el.matches('.studio-search input') ? el.closest('.studio-search') : el).getBoundingClientRect().height*100)/100,minHeight:getComputedStyle(el).minHeight,controlSize:getComputedStyle(el).getPropertyValue('--ui-control-size').trim()}))
   return {overflow,documentOverflow:document.documentElement.scrollWidth>innerWidth+1,controls}
  })
  inventory.push({name,width,...result});if(result.documentOverflow||result.overflow.length)issues.push({name,width,overflow:result.overflow,documentOverflow:result.documentOverflow})
 }
 await mkdir('/tmp/lingora-design-system-qa',{recursive:true})
 for(const width of WIDTHS){
  await page.setViewportSize({width,height:800})
  await page.getByRole('button',{name:'首页',exact:true}).click()
  for(const tab of TABS){await openStudioView(page,tab);await inspect(tab,width);if((width===320||width===1280)&&['合成','歌曲创作'].includes(tab))await page.screenshot({path:`/tmp/lingora-design-system-qa/${tab}-${width}.png`})}
  for(const workspace of ['对话','资料','设置']){await page.getByRole('button',{name:workspace,exact:true}).click();await inspect(workspace,width)}
  await page.getByRole('button',{name:'对话',exact:true}).click()
  await page.getByRole('button',{name:'语音设置',exact:true}).click();await page.getByRole('dialog',{name:'语音设置',exact:true}).waitFor();await inspect('语音设置弹层',width);await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'对话',exact:true}).click();await page.getByRole('button',{name:'历史会话',exact:true}).click();await page.getByRole('dialog',{name:'历史会话',exact:true}).waitFor();await inspect('历史会话弹层',width);await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'首页',exact:true}).click();await openDemoLibrary(page);await page.getByRole('dialog',{name:'样本与演示',exact:true}).waitFor();await inspect('样本演示弹层',width);await page.keyboard.press('Escape')
 }
 await writeFile('/tmp/lingora-design-system-qa/inventory.json',JSON.stringify(inventory,null,2))
 assert.deepEqual(issues,[])
 const controlIssues=inventory.flatMap(({name,width,controls})=>controls.filter(control=>(control.expected!==null&&Math.abs(control.height-control.expected)>0.5)||(control.minimum!==null&&control.height<control.minimum-0.5)).map(control=>({name,width,label:control.label,class:control.class,height:control.height,expected:control.expected,minimum:control.minimum})))
 assert.deepEqual(controlIssues,[])
})

test('design system: header new conversation and microphone enter dialogue from default studio home without losing workbench draft',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}})
 await page.addInitScript(()=>{
  window.audioUnlocks=0;window.mockCaptureRequests=0
  class TestAudioContext { constructor(){this.state='running';this.currentTime=0;this.sampleRate=24000;this.destination={}} resume(){window.audioUnlocks++;return Promise.resolve()} close(){this.state='closed';return Promise.resolve()} }
  window.AudioContext=TestAudioContext;window.webkitAudioContext=TestAudioContext
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{addEventListener(){},removeEventListener(){},getUserMedia:async()=>{window.mockCaptureRequests++;throw new DOMException('Isolated test does not capture physical audio','NotAllowedError')}}})
 })
 await page.goto(url);await page.locator('#studio-panel-overview:not([hidden])').waitFor();assert.equal(await page.locator('.app-rail').getByRole('button',{name:'首页',exact:true}).getAttribute('aria-current'),'page')
 await openStudioView(page,'合成')
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('保留工作台的未生成草稿')
 await page.getByRole('button',{name:'新会话',exact:true}).click();await page.getByLabel('对话输入').waitFor();assert.equal(await page.getByRole('button',{name:'对话',exact:true}).getAttribute('aria-current'),'page')
 await page.getByRole('button',{name:'首页',exact:true}).click();await openStudioView(page,'合成');assert.equal(await page.getByRole('textbox',{name:'文稿',exact:true}).inputValue(),'保留工作台的未生成草稿')
 await page.reload();await page.getByRole('button',{name:'首页',exact:true}).click();await page.locator('#studio-panel-overview:not([hidden])').waitFor();assert.equal(await page.locator('.app-rail').getByRole('button',{name:'首页',exact:true}).getAttribute('aria-current'),'page')
 await openStudioView(page,'合成')
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('麦克风操作前的工作台草稿')
 assert.equal(await page.getByRole('button',{name:'开启麦克风',exact:true}).count(),0)
 await page.getByRole('button',{name:'对话',exact:true}).click()
 await page.getByRole('button',{name:'开启麦克风',exact:true}).click();await page.getByLabel('对话输入').waitFor();assert.equal(await page.getByRole('button',{name:'对话',exact:true}).getAttribute('aria-current'),'page');assert.ok(await page.evaluate(()=>window.audioUnlocks>0))
 await page.getByRole('button',{name:'首页',exact:true}).click();await openStudioView(page,'合成');assert.equal(await page.getByRole('textbox',{name:'文稿',exact:true}).inputValue(),'麦克风操作前的工作台草稿')
})
