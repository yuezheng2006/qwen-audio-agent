import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'

async function fixture(t){
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:768,height:560}})
 await page.route('**/resource-harness',r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/resource-harness.js"></script>'}))
 await page.route('**/resource-harness.js',r=>r.fulfill({contentType:'application/javascript',body:`import React from '/node_modules/.vite/deps/react.js';import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;await import('/src/styles.css');await import('/src/conversation-workspace.css');await import('/src/conversation-header.css');await import('/src/local-resources.css');await import('/src/ui-controls.css');const {default:Resources}=await import('/src/LocalResourcesPanel.jsx');const {default:Composer}=await import('/src/composer/MultimodalComposer.jsx');window.sent=[];ReactDOM.createRoot(document.getElementById('root')).render(React.createElement('main',{style:{padding:16}},React.createElement(Resources,{active:true}),React.createElement(Composer,{onSend:parts=>window.sent.push(parts)})));`}))
 await page.goto(url)
 return {page,open:()=>page.goto(url+'/resource-harness')}
}

test('local resources: manual file and folder grants revoke safely and failed saves retain draft with visible confirmation controls',{timeout:90000},async t=>{
 const {page,open}=await fixture(t);let resources=[];let fail=false;const writes=[]
 await page.route('**/api/local-resources*',async r=>{
  const method=r.request().method();if(method==='GET')return r.fulfill({json:{resources,toolsSupported:true}})
  writes.push({method,body:r.request().postDataJSON()});if(fail)return r.fulfill({status:400,json:{error:'路径不存在，请检查后重试。'}})
  const data=r.request().postDataJSON();const resource={...data,id:`res-${resources.length}`,name:data.path.split('/').at(-1)};resources.push(resource);return r.fulfill({json:{resource}})
 })
 await page.route('**/api/local-resources/*',r=>{writes.push({method:r.request().method()});resources=resources.filter(x=>!r.request().url().endsWith(x.id));return r.fulfill({json:{ok:true}})})
 await open();const panel=page.getByRole('region',{name:'本机资源',exact:true});await panel.getByText('尚未授权。选择本次需要使用的文件即可开始。').waitFor()
 const trigger=panel.getByRole('button',{name:'选择文件',exact:true});await trigger.click();await page.getByLabel('资源完整路径').fill('/tmp/活动表.xlsx')
 const dialog=page.getByRole('dialog',{name:'允许只读访问文件',exact:true});await dialog.waitFor()
 const bounds=await dialog.evaluate(el=>{const r=el.getBoundingClientRect(),footer=el.querySelector('.resource-grant-footer').getBoundingClientRect();return {top:r.top,bottom:r.bottom,overflow:el.scrollWidth>el.clientWidth,footerBottom:footer.bottom,viewport:innerHeight}});assert.ok(bounds.top>=0&&bounds.bottom<=bounds.viewport);assert.equal(bounds.overflow,false);assert.ok(bounds.footerBottom<=bounds.viewport)
 await mkdir('/tmp/lingora-local-resources-qa',{recursive:true});await page.screenshot({path:'/tmp/lingora-local-resources-qa/grant-768x560.png'})
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});const restoredFocus=await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='选择文件',null,{timeout:1500}).then(()=>true,()=>false);assert.equal(writes.length,0)
 await trigger.click();await page.getByLabel('资源完整路径').fill('/tmp/活动表.xlsx');fail=true;await page.getByRole('button',{name:'允许只读访问',exact:true}).click();await page.getByRole('alert').getByText('路径不存在，请检查后重试。',{exact:true}).waitFor();assert.equal(await page.getByLabel('资源完整路径').inputValue(),'/tmp/活动表.xlsx');assert.equal(await panel.getByText('已允许受控工具只读访问。',{exact:true}).count(),0)
 fail=false;await page.getByRole('button',{name:'允许只读访问',exact:true}).click();await panel.getByText('活动表.xlsx',{exact:true}).waitFor()
 await panel.getByRole('button',{name:'选择文件夹',exact:true}).click();await page.getByLabel('资源完整路径').fill('/tmp/活动资料');await page.getByLabel('资源授权有效期').selectOption('persistent');await page.getByRole('button',{name:'允许只读访问',exact:true}).click();await panel.getByText('活动资料',{exact:true}).waitFor()
 assert.deepEqual(writes.filter(x=>x.method==='POST').map(x=>x.body),[{kind:'file',path:'/tmp/活动表.xlsx',duration:'runtime'},{kind:'file',path:'/tmp/活动表.xlsx',duration:'runtime'},{kind:'directory',path:'/tmp/活动资料',duration:'persistent'}])
 await panel.getByRole('button',{name:'撤销 活动表.xlsx 的访问',exact:true}).click();await panel.getByText('已撤销，后续受控读取将被拒绝。已发送的内容不会自动删除。').waitFor();assert.equal(await panel.getByText('活动表.xlsx',{exact:true}).count(),0);assert.deepEqual(await page.evaluate(()=>window.sent),[]);assert.equal(restoredFocus,true,'Escape must restore grant opener focus')
})

test('local resources composer: selecting a grant never sends automatically and revoked resources block submission',{timeout:90000},async t=>{
 const {page,open}=await fixture(t);let resources=[{id:'read-only-1',name:'活动手册',path:'/tmp/手册.md',kind:'file',duration:'runtime'}]
 await page.route('**/api/local-resources',r=>r.fulfill({json:{resources,toolsSupported:true}}));await open()
 const attach=page.getByRole('button',{name:'添加图片或文件',exact:true});await attach.click();const manager=page.getByRole('dialog',{name:'添加对话资源',exact:true});await manager.getByRole('button',{name:'用于对话',exact:true}).click();await manager.waitFor({state:'hidden'});await page.getByText('活动手册 · 只读',{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>window.sent),[])
 await page.getByLabel('对话输入').fill('请总结这份资料');resources=[];await page.getByRole('button',{name:'发送',exact:true}).click();await page.getByRole('alert').getByText('部分资源授权已失效或被撤销，请移除后重新选择。',{exact:true}).waitFor();assert.deepEqual(await page.evaluate(()=>window.sent),[]);assert.equal(await page.getByLabel('对话输入').inputValue(),'请总结这份资料')
 await page.getByRole('button',{name:'移除资源 活动手册',exact:true}).click();await attach.click();await manager.waitFor();await page.keyboard.press('Escape');await manager.waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='添加图片或文件',null,{timeout:1500})
})

test('local resources App: global settings navigation opens the actual resource grant screen',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:768,height:560}});const writes=[]
 page.on('request',request=>{if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(request.url())})
 await page.route('**/api/local-resources',r=>r.fulfill({json:{resources:[],toolsSupported:true}}))
 await page.goto(url);await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'本机资源',exact:true}).click()
 const panel=page.getByRole('region',{name:'本机资源',exact:true});await panel.getByText('尚未授权。选择本次需要使用的文件即可开始。').waitFor();await panel.getByRole('button',{name:'选择文件',exact:true}).click()
 const dialog=page.getByRole('dialog',{name:'允许只读访问文件',exact:true});await dialog.waitFor();await page.getByLabel('资源完整路径').fill('/tmp/只读资料.md');assert.equal(await dialog.getByRole('button',{name:'允许只读访问',exact:true}).isEnabled(),true)
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});assert.deepEqual(writes,[])
})

test('local resources: network failures use Chinese guidance and retry recovers without granting access', {timeout:90000}, async t => {
 const {page,open}=await fixture(t);let offline=true;const methods=[]
 await page.route('**/api/local-resources',r=>{methods.push(r.request().method());return offline?r.abort('failed'):r.fulfill({json:{resources:[],toolsSupported:true}})})
 await open();await page.getByRole('alert').getByText('无法连接本机资源服务，请检查本机服务连接后重试。',{exact:true}).waitFor()
 assert.equal(await page.getByText('Load failed',{exact:true}).count(),0)
 offline=false;await page.getByRole('button',{name:'重试',exact:true}).click();await page.getByText('尚未授权。选择本次需要使用的文件即可开始。',{exact:true}).waitFor()
 assert.ok(methods.every(method=>method==='GET'))
})
