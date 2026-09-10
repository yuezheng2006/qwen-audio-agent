import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'

test('media settings: native configuration preserves secrets and drafts, clears paths and saves without installing or restarting',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage()
 await page.addInitScript(()=>{
  window.mediaSettingsCalls=[];window.failMediaSave=true
  let environment={media:{SINGING_ACE_URL:'http://127.0.0.1:8001',SINGING_SEED_PYTHON:'/existing/python',LINGORA_AUTOSUBS_PATH:'/Applications/AutoSubs.app'},services:{SINGING_ACE_API_KEY:true}}
  window.__TAURI_INTERNALS__={invoke:async(command,args)=>{window.mediaSettingsCalls.push({command,args});if(command==='environment_status')return environment;if(command==='configure_services'){if(window.failMediaSave)throw new Error('媒体配置写入失败');environment={...environment,media:{...environment.media,...Object.fromEntries(Object.entries(args.settings).filter(([key])=>key!=='SINGING_ACE_API_KEY'))},saved:true,restartRequired:true};return environment}return null}}
 })
 await page.route('**/media-settings-harness',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#111;color:#ddd;font-family:Arial}</style><div id="root"></div><script type="module" src="/media-settings-harness.js"></script>'}))
 await page.route('**/media-settings-harness.js',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;const {default:Panel}=await import('/src/LocalMediaSettingsPanel.jsx');function App(){const [active,setActive]=React.useState(true);return React.createElement(React.Fragment,null,React.createElement('button',{onClick:()=>setActive(v=>!v)},'切换页面'),React.createElement(Panel,{active,onEnvironmentChange:data=>window.changedEnvironment=data}))}ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));`}))
 await page.goto(url);await page.goto(url+'/media-settings-harness');await page.getByText('高级 · 本地引擎与字幕扩展',{exact:true}).click();await page.getByText('ACE-Step API 密钥 · 已配置',{exact:true}).waitFor()
 assert.equal(await page.getByLabel('ACE-Step API 密钥',{exact:true}).inputValue(),'')
 assert.equal(await page.getByRole('button',{name:'保存媒体配置',exact:true}).isDisabled(),true)
 await page.getByLabel('Seed-VC Python 路径',{exact:true}).fill('')
 await page.getByLabel('ACE-Step 服务地址',{exact:true}).fill('http://127.0.0.1:8002')
 await page.getByRole('button',{name:'保存媒体配置',exact:true}).click();await page.getByRole('alert').filter({hasText:'媒体配置写入失败'}).waitFor()
 assert.equal(await page.getByLabel('ACE-Step 服务地址',{exact:true}).inputValue(),'http://127.0.0.1:8002')
 await page.getByRole('button',{name:'切换页面'}).click();await page.getByRole('button',{name:'切换页面'}).click();await page.getByText('高级 · 本地引擎与字幕扩展',{exact:true}).click();assert.equal(await page.getByLabel('Seed-VC Python 路径',{exact:true}).inputValue(),'')
 await page.evaluate(()=>window.failMediaSave=false);await page.getByRole('button',{name:'保存媒体配置',exact:true}).click();await page.getByRole('status').filter({hasText:'媒体配置已保存在本机'}).waitFor()
 const calls=await page.evaluate(()=>window.mediaSettingsCalls);const writes=calls.filter(call=>call.command==='configure_services');assert.deepEqual(writes.at(-1).args.settings,{SINGING_SEED_PYTHON:'',SINGING_ACE_URL:'http://127.0.0.1:8002'});assert.equal(calls.some(call=>/start|install|download/.test(call.command)),false)
 assert.equal(await page.getByLabel('AutoSubs 路径',{exact:true}).inputValue(),'/Applications/AutoSubs.app')
 await page.getByLabel('ACE-Step API 密钥',{exact:true}).fill('new-secret');await page.getByRole('button',{name:'保存媒体配置',exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[aria-label="ACE-Step API 密钥"]').value==='');assert.equal(await page.evaluate(()=>window.mediaSettingsCalls.filter(call=>call.command==='configure_services').at(-1).args.settings.SINGING_ACE_API_KEY),'new-secret')
 await page.getByLabel('Mureka API 密钥',{exact:true}).fill('mureka-fixture');await page.getByLabel('Mureka 账户区域',{exact:true}).selectOption('china');await page.getByRole('button',{name:'保存媒体配置',exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[aria-label="Mureka API 密钥"]').value==='');assert.deepEqual(await page.evaluate(()=>window.mediaSettingsCalls.filter(call=>call.command==='configure_services').at(-1).args.settings),{MUREKA_API_KEY:'mureka-fixture',SINGING_MUREKA_REGION:'china'});
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:800});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
})
