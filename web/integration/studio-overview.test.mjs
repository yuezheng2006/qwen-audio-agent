import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'

test('studio overview: core capabilities stay reachable through missing and failed readiness checks',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();let fail=false;const requests=[]
 await page.route('**/api/studio/readiness',r=>{requests.push(r.request().method());return r.fulfill(fail?{status:503,json:{error:'offline'}}:{json:{checkedAt:new Date().toISOString(),items:[{id:'ffmpeg',label:'FFmpeg',status:'ready',detail:'工具可执行'},{id:'ffprobe',label:'FFprobe',status:'ready'},{id:'asr',label:'ASR',status:'missing',detail:'尚未配置识别模型'},{id:'tts',label:'TTS',status:'configured',detail:'仅验证配置'},{id:'minimax-music',label:'MiniMax 在线歌曲',status:'missing'},{id:'mureka',label:'Mureka 在线歌曲',status:'missing'},{id:'ace-step',label:'ACE-Step',status:'missing'},{id:'seed-vc',label:'Seed-VC',status:'missing'}]}})})
 await page.route('**/overview-harness',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#111;color:#ddd;font-family:Arial}</style><div id="root"></div><script type="module" src="/overview-harness.js"></script>'}))
 await page.route('**/overview-harness.js',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;const {default:Panel}=await import('/src/StudioOverview.jsx');window.destinations=[];ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Panel,{open:true,onNavigate:view=>window.destinations.push(view),onOpenSettings:()=>window.destinations.push('settings'),onOpenDemos:()=>window.destinations.push('demos'),onOpenConversation:()=>window.destinations.push('conversation')}));`}))
 await page.goto(url);await page.goto(url+'/overview-harness');await page.getByRole('heading',{name:'首页',exact:true}).waitFor()
 assert.equal(await page.getByRole('button',{name:'打开工作台'}).count(),0)
 assert.equal(await page.getByText('工作台',{exact:true}).count(),0)
 const entries=[['开始对话','conversation'],['打开声音库','gallery'],['打开声音设计','design'],['打开声音克隆','clone']]
 for(const [name] of entries)await page.getByRole('button',{name,exact:true}).click()
 assert.deepEqual(await page.evaluate(()=>window.destinations),entries.map(([,view])=>view))
 assert.equal(await page.getByRole('button',{name:'打开视频配音'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'打开故事'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'打开有声读物'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'打开转录'}).count(),0)
 await page.getByRole('button',{name:'样本与演示',exact:true}).click()
 await page.getByText('本机与服务',{exact:true}).click()
 await page.getByRole('button',{name:'打开设置',exact:true}).click()
 assert.deepEqual((await page.evaluate(()=>window.destinations)).slice(-2),['demos','settings'])
 await page.getByText('5 项配置待补充（含可选服务），不影响其他已配置能力。').waitFor()
 await mkdir('/tmp/lingora-overview-qa',{recursive:true});for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:800});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);for(const [name] of entries)assert.equal(await page.getByRole('button',{name,exact:true}).isEnabled(),true);if(width===320||width===1280)await page.screenshot({path:`/tmp/lingora-overview-qa/overview-${width}.png`,fullPage:true})}
 fail=true;await page.getByRole('button',{name:'重新检查',exact:true}).click();await page.getByText('暂时无法读取依赖状态，仍可进入各项功能。').waitFor();await page.getByRole('button',{name:'开始对话',exact:true}).click();assert.equal((await page.evaluate(()=>window.destinations)).at(-1),'conversation');assert.ok(requests.length>=2);assert.ok(requests.every(method=>method==='GET'))
})
