import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { browserFixture } from './browser-fixture.mjs';

test('global settings: category switch search and agent save stay on a 3-pane shell', {timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();
 await page.addInitScript(()=>{
  window.settingsCalls=[];window.failSave=true;window.failStart=false;
  const environment={runtimeReady:true,localSpeech:true,services:{},agent:{protocol:'codex',codexWorkspace:'/tmp/project',claudeWorkspace:'/tmp/claude',executables:{claude:{installed:false},codex:{installed:true}}},configDirectory:'/tmp/qwaudio',dataDirectory:'/tmp/qwaudio'};
  window.__TAURI_INTERNALS__={invoke:async(command,args)=>{window.settingsCalls.push({command,args});if(command==='environment_status')return environment;if(command==='client_info')return {product:'Lingora',client:'tauri',version:'0.1.0',platform:'darwin',architecture:'aarch64'};if(command==='updater_status')return {phase:'idle',currentVersion:'0.1.0',updateVersion:'',percent:0,message:''};if(command==='updater_check')return {phase:'error',currentVersion:'0.1.0',updateVersion:'',percent:0,message:'当前构建尚未配置自动更新通道'};if(command==='updater_install')throw new Error('没有已下载的更新可安装');if(command==='gateway_health')return {reachable:true};if(command==='gateway_start')return window.failStart?{ok:false,error:'测试启动失败'}:{ok:true};if(command==='gateway_stop')return {ok:true};if(command==='configure_services'){if(window.failSave)throw new Error('测试保存失败');environment.agent.protocol=args.settings.AGENT_PROTOCOL;environment.agent.codexWorkspace=args.settings.CODEX_WORKSPACE||environment.agent.codexWorkspace;return {...environment,saved:true,restartRequired:true}};return null;}};
 });
 let tasks=[{id:'running',status:'waiting_for_input'}];await page.route('**/api/tasks?*',r=>r.fulfill({json:{tasks}}));
 let memoryDocuments=[{id:'user_document',scope:'user',format:'markdown',editable:true,revision:'r1',content:'- 我偏好中文简洁回答。'}];
 async function handleMemory(route){
  const request=route.request();
  if(request.method()==='GET')return route.fulfill({json:{documents:memoryDocuments}});
  if(request.method()==='PATCH'){
   const body=request.postDataJSON()||{};
   for(const change of body.changes||[]){
    const scope=change.document==='user'?'user':'memory';
    let document=memoryDocuments.find(item=>item.scope===scope);
    if(!document){
     document={id:`${scope}_document`,scope,format:'markdown',editable:true,revision:'r0',content:`# ${scope.toUpperCase()}`};
     memoryDocuments=[...memoryDocuments,document];
    }
    let content=document.content;
    for(const edit of change.edits||[])content=content.replace(edit.old_text,edit.new_text);
    if(change.append)content=`${content.replace(/\s+$/u,'')}\n${change.append}`;
    const next={...document,revision:`r${Date.now()}`,content};
    memoryDocuments=memoryDocuments.map(item=>item.scope===scope?next:item);
   }
   return route.fulfill({json:{changed:1,documents:memoryDocuments}});
  }
  return route.fallback();
 }
 await page.route('**/api/memory?*',handleMemory);
 await page.route('**/api/memory',handleMemory);
 await page.goto(url);await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('heading',{level:1,name:'外观',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'外观',exact:true}).getAttribute('aria-current'),'page');
 await page.getByRole('button',{name:'记忆',exact:true}).click();
 await page.getByRole('heading',{level:1,name:'记忆',exact:true}).waitFor();
 await page.getByText('我偏好中文简洁回答。',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'修改',exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'记住',exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'导出记忆',exact:true}).count(),1);
 page.once('dialog',dialog=>dialog.accept());
 await page.getByLabel('导入记忆文件').setInputFiles({
  name:'lingora-memory.json',
  mimeType:'application/json',
  buffer:Buffer.from(JSON.stringify({
   kind:'lingora.memory-backup',
   version:1,
   documents:[{scope:'user',content:'- 从备份恢复的偏好。'}],
  })),
 });
 await page.getByText('从备份恢复的偏好。',{exact:true}).waitFor();
 await page.getByLabel('搜索设置').fill('更新');
 assert.equal(await page.getByRole('button',{name:'外观',exact:true}).count(),0);
 await page.getByRole('button',{name:'更新',exact:true}).click();
 await page.getByRole('heading',{level:1,name:'更新',exact:true}).waitFor();
 await page.getByLabel('搜索设置').fill('');
 await page.keyboard.press('ControlOrMeta+k');
 assert.equal(await page.getByLabel('搜索设置').evaluate(el=>el===document.activeElement),true);
 await page.getByRole('button',{name:'本地 Agent',exact:true}).click();
 await page.getByText('Claude Code：未安装 · Codex：已安装',{exact:true}).waitFor();
 const directory=page.getByLabel('Agent 工作目录');await directory.fill('/tmp/draft-project');
 await page.getByLabel('本地 Agent',{exact:true}).selectOption('claude');await directory.fill('/tmp/claude-draft');await page.getByLabel('本地 Agent',{exact:true}).selectOption('codex');assert.equal(await directory.inputValue(),'/tmp/draft-project');
 await page.getByRole('button',{name:'保存 Agent 设置',exact:true}).click();await page.getByRole('alert').getByText('测试保存失败',{exact:true}).waitFor();assert.equal(await directory.inputValue(),'/tmp/draft-project');
 await page.getByRole('button',{name:'对话',exact:true}).click();await page.getByRole('button',{name:'设置',exact:true}).click();assert.equal(await directory.inputValue(),'/tmp/draft-project');
 await page.evaluate(()=>window.failSave=false);const before=await page.evaluate(()=>window.settingsCalls.filter(x=>x.command==='gateway_stop').length);await page.getByRole('button',{name:'保存 Agent 设置',exact:true}).click();await page.getByText('设置已保存，重启本机服务后生效。',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.settingsCalls.filter(x=>x.command==='gateway_stop').length),before);
 await page.getByRole('button',{name:'重启本机服务',exact:true}).click();await page.getByRole('alert').getByText(/仍有活动任务/).waitFor();assert.equal(await page.evaluate(()=>window.settingsCalls.filter(x=>x.command==='gateway_stop').length),before);
 tasks=[];await page.evaluate(()=>window.failStart=true);await page.getByRole('button',{name:'重启本机服务',exact:true}).click();await page.getByRole('alert').getByText('测试启动失败',{exact:true}).waitFor();await page.evaluate(()=>window.failStart=false); await page.getByRole('button',{name:'重试启动服务',exact:true}).click();await page.getByText('本机服务已重新启动。',{exact:true}).waitFor();
 await page.getByRole('button',{name:'更新',exact:true}).click();
 await page.getByRole('button',{name:'检查更新',exact:true}).click();await page.getByText('0.1.0 · 当前构建尚未配置自动更新通道',{exact:true}).waitFor();
 await mkdir('/tmp/lingora-settings-qa',{recursive:true});for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:800});assert.equal(await page.locator('.app-rail').evaluate(el=>el.scrollWidth<=el.clientWidth),true);assert.equal(await page.locator('.workspace-settings').evaluate(el=>el.scrollWidth<=el.clientWidth),true);for(const name of ['首页','对话','资料','设置'])assert.equal(await page.getByRole('button',{name,exact:true}).isVisible(),true);await page.screenshot({path:`/tmp/lingora-settings-qa/settings-${width}.png`});}
});
