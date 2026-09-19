import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { browserFixture, openStudio, openStudioView } from './browser-fixture.mjs';

test('voice library: hidden profile stays out of selectors and explicit default controls fit small screens', {timeout:90000}, async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}});const writes=[];let rejectConfirm=true;let active={voice:'one',provider:'dashscope'};
 page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url());});
 let profiles=[{id:'hidden',label:'雷军·年度演讲·降噪',remote_voice_id:'hidden'},{id:'one',label:'清朗旁白',remote_voice_id:'one',has_preview:true},{id:'safe',label:'雷军民',remote_voice_id:'safe'},{id:'two',label:'温暖叙事',remote_voice_id:'two'}].map(p=>({...p,provider:'dashscope',status:'ready'}));
 await page.route('**/api/health',r=>r.fulfill({json:{ok:true,realtimeProvider:'dashscope',realtimeProviders:[{key:'cascade',label:'级联'},{key:'dashscope',label:'实时'}]}}));
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles,active}}));
 await page.route('**/api/voice/capabilities',r=>r.fulfill({json:{providers:[{id:'dashscope',can_preview:true}]}}));
 await page.route('**/api/voice/profiles/two',r=>{profiles=profiles.filter(p=>p.id!=='two');return r.fulfill({json:{ok:true}});});
 await page.route('**/api/voice/confirm',r=>{if(rejectConfirm)return r.fulfill({status:500,json:{error:'保存失败测试'}});const id=r.request().postDataJSON().profile_id;active={voice:id,provider:'dashscope'};return r.fulfill({json:{applied_to:'new_sessions',reconnect_required:true,realtime_provider:'cascade',voice_selection:{...active,model:'tts-test'}}});});
 await openStudio(page,url);
 await page.locator('.studio-voice-list').getByText('清朗旁白',{exact:true}).waitFor();
 assert.equal(await page.locator('.studio-voice-list').getByText('雷军',{exact:true}).count(),1);assert.equal(await page.locator('.voice-row-name').getByText('雷军',{exact:true}).count(),0);
 await openStudioView(page,'声音库');
 await page.getByRole('listitem').filter({hasText:'清朗旁白'}).waitFor();
 for (const label of ['卡片视图','列表视图']) assert.ok(await page.getByRole('button',{name:label,exact:true}).locator('svg').evaluate(el=>el.getBoundingClientRect().width>=14),'view icon must remain legible');
 assert.equal(await page.locator('.voice-row-name').getByText('雷军',{exact:true}).count(),1);
 await page.getByRole('listitem').filter({has: page.locator('.voice-row-name').getByText('雷军',{exact:true})}).getByRole('button',{name:'设为对话音色',exact:true}).waitFor();
 await page.locator('.voice-row-name').getByText('雷军民',{exact:true}).waitFor();
 const currentCard=page.getByRole('listitem').filter({hasText:'清朗旁白'});
 await currentCard.getByText('对话默认',{exact:true}).waitFor();
 assert.equal(await currentCard.getAttribute('aria-current'),'true');
 assert.equal(await currentCard.getByRole('button',{name:'设为对话音色',exact:true}).count(),0);
 await page.locator('.voice-gallery-meta').getByText('清朗旁白',{exact:true}).waitFor();
 await page.getByRole('listitem').filter({hasText:'温暖叙事'}).getByText('温暖叙事',{exact:true}).click();assert.deepEqual(writes,[]);
 await mkdir('/tmp/lingora-voice-library-qa',{recursive:true});
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:800});
  assert.equal(await page.locator('.voice-gallery').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.screenshot({path:`/tmp/lingora-voice-library-qa/gallery-${width}x800.png`});
 }
 await page.getByRole('listitem').filter({hasText:'清朗旁白'}).getByRole('button',{name:'更多操作 清朗旁白',exact:true}).click();
 assert.equal(await page.getByRole('menuitem',{name:'下载 清朗旁白 试听'}).getAttribute('href'),'/api/voice/profiles/one/preview?download=1');
 await page.keyboard.press('Escape');
 await page.getByRole('listitem').filter({hasText:'雷军民'}).getByRole('button',{name:'设为对话音色',exact:true}).click();
 await page.getByRole('button',{name:'确认切换并开新会话',exact:true}).click();
 await page.getByText('保存失败测试',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.realtimeProvider')),null);
 rejectConfirm=false;
  await page.getByRole('listitem').filter({hasText:'雷军民'}).getByRole('button',{name:'设为对话音色',exact:true}).click();
  await page.getByRole('button',{name:'确认切换并开新会话',exact:true}).click();
  await page.getByRole('button',{name:'语音设置',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.realtimeProvider')),'cascade');
  await page.getByRole('button',{name:'语音设置',exact:true}).click();
  await page.getByRole('dialog',{name:'语音设置',exact:true}).getByRole('option',{name:'雷军民'}).waitFor();
  await page.keyboard.press('Escape');
  await openStudioView(page,'声音库');
  await page.getByRole('button',{name:'列表视图'}).click();
 await page.getByRole('switch',{name:'显示试稿样本',exact:true}).check();assert.equal(await page.locator('.voice-row-name').getByText('雷军',{exact:true}).count(),1);
 await page.getByRole('listitem').filter({hasText:'温暖叙事'}).getByRole('button',{name:'更多操作 温暖叙事',exact:true}).click();
 await page.getByRole('menuitem',{name:'删除 温暖叙事'}).click();
 await page.getByRole('button',{name:'取消删除',exact:true}).click();
 await page.getByRole('listitem').filter({hasText:'温暖叙事'}).getByRole('button',{name:'更多操作 温暖叙事',exact:true}).click();
 await page.getByRole('menuitem',{name:'删除 温暖叙事'}).click();
 await page.getByRole('button',{name:'确认删除音色',exact:true}).click();
 await page.getByRole('listitem').filter({hasText:'温暖叙事'}).waitFor({state:'detached'});
 assert.equal(writes.length,3);assert(writes[2].endsWith('/api/voice/profiles/two'));
});

test('voice selectors: story and workbench use one recommended real profile per voice', {timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:390,height:800}});
 const profiles=[{id:'best',label:'罗永浩·大连·降噪',status:'confirmed'},{id:'old',label:'罗永浩·其他·降噪',status:'ready'},{id:'draft',label:'罗永浩',status:'ready'},{id:'liu',label:'刘震云·降噪',status:'ready'},{id:'hidden',label:'雷军·降噪',status:'ready'}].map(p=>({...p,remote_voice_id:p.id,provider:'dashscope'}));
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles,active:{}}}));await openStudio(page,url);
 const names=page.locator('.studio-voice-list strong');await names.filter({hasText:'罗永浩'}).waitFor();assert.deepEqual((await names.allTextContents()).sort(),['刘震云','罗永浩','雷军']);
 await openStudioView(page,'故事');const voices=page.getByLabel('主持 1 音色');await voices.locator('option[value=best]').waitFor({state:'attached'});
 assert.deepEqual(await voices.locator('option').evaluateAll(options=>options.map(o=>[o.value,o.textContent])),[['','选择音色'],['best','罗永浩'],['liu','刘震云'],['hidden','雷军']]);await voices.selectOption('best',{force:true});assert.equal(await voices.inputValue(),'best');
 await page.screenshot({path:'/tmp/lingora-voice-library-qa/story-recommended-390.png'});
 const mutations=[];page.on('request',request=>{if(request.method()==='POST')mutations.push(request.url())});
 await openStudioView(page,'声音库');await page.getByRole('listitem').filter({hasText:'刘震云'}).getByRole('button',{name:'更多操作 刘震云',exact:true}).click();await page.getByRole('menuitem',{name:'用于合成',exact:true}).click();await page.locator('.studio-voice-option[aria-pressed="true"]').getByText('刘震云',{exact:true}).waitFor();assert.equal(await page.locator('#studio-panel-podcast:not([hidden])').count(),1);assert.deepEqual(mutations,[]);
});

test('voice preview: loading can be cancelled or switched, playback errors surface and retry does not lock selection', {timeout:90000},async t=>{
 const {readFile}=await import('node:fs/promises');const wav=await readFile(new URL('../public/demos/lingora/media/voice-agent-demo.wav',import.meta.url));
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:390,height:800}});
 const profiles=['甲','乙'].map((label,index)=>({id:String(index),label,provider:'dashscope',remote_voice_id:String(index),status:'ready',has_preview:true}));
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles,active:{}}}));await page.route('**/api/voice/capabilities',r=>r.fulfill({json:{providers:[{id:'dashscope',can_preview:true}]}}));
 let release;await page.route('**/api/voice/profiles/0/preview',async r=>{await new Promise(resolve=>{release=resolve});await r.fulfill({contentType:'audio/wav',body:wav}).catch(()=>{});});let broken=true;
 await page.route('**/api/voice/profiles/1/preview',r=>r.fulfill({contentType:'audio/wav',body:broken?Buffer.from('invalid audio'):wav}));
 await openStudio(page,url);await openStudioView(page,'声音库');await page.getByRole('button',{name:'试听 甲',exact:true}).click();await page.getByRole('button',{name:'取消加载 甲',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'设为对话音色',exact:true}).first().isEnabled(),true);
 await page.getByRole('button',{name:'取消加载 甲',exact:true}).click();release?.();await page.getByRole('button',{name:'试听 甲',exact:true}).waitFor();
 await page.getByRole('button',{name:'试听 甲',exact:true}).click();await page.getByRole('button',{name:'取消加载 甲',exact:true}).waitFor();await page.getByRole('button',{name:'试听 乙',exact:true}).click();release?.();await page.locator('.voice-inline-error').waitFor();
 broken=false;await page.locator('.voice-inline-error').getByRole('button',{name:'重试',exact:true}).click();await page.getByRole('button',{name:'停止试听',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'设为对话音色',exact:true}).first().isEnabled(),true);
 await page.getByRole('button',{name:'停止试听',exact:true}).click();await page.getByRole('button',{name:'试听 乙',exact:true}).waitFor();
});

test('voice preview native transport: cached media and download target the gateway instead of the app origin', {timeout:90000},async t=>{
 const {readFile}=await import('node:fs/promises');const wav=await readFile(new URL('../public/demos/lingora/media/voice-agent-demo.wav',import.meta.url));
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();
 await page.addInitScript(()=>{window.__LINGORA_GATEWAY_ORIGIN__='http://127.0.0.1:3101';window.nativeMediaElements=0;window.nativeBufferStarts=0;window.Audio=new Proxy(window.Audio,{construct(target,args){window.nativeMediaElements++;return Reflect.construct(target,args)}});const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){window.nativeBufferStarts++;return start.apply(this,args)};window.__TAURI_INTERNALS__={invoke:async command=>command==='environment_status'?{services:{DASHSCOPE_API_KEY:true}}:command==='gateway_health'?{reachable:true}:{ok:true}};});
 let mediaReads=0;
 await page.route('http://127.0.0.1:3101/**',route=>{const path=new URL(route.request().url()).pathname;
 if(path==='/api/voice/profiles')return route.fulfill({json:{profiles:[{id:'native',label:'原生试听',provider:'dashscope',remote_voice_id:'native',status:'ready',has_preview:true}],active:{}}});
 if(path==='/api/voice/profiles/native/preview'){mediaReads++;return route.fulfill({contentType:'audio/wav',body:wav,headers:{'Content-Disposition':'attachment; filename="preview.wav"'}});}
 if(path==='/api/health')return route.fulfill({json:{ok:true,realtimeProviders:[]}});
 if(path==='/api/voice/capabilities')return route.fulfill({json:{providers:[]}});return route.fulfill({status:503,json:{error:'isolated'}});
 });
 await openStudio(page,url);await openStudioView(page,'声音库');await page.getByRole('button',{name:'试听 原生试听',exact:true}).click();await page.getByRole('button',{name:'停止试听',exact:true}).waitFor();assert.equal(mediaReads,1);assert.equal(await page.evaluate(()=>window.nativeMediaElements),0);assert.equal(await page.evaluate(()=>window.nativeBufferStarts),1);
 await page.getByRole('listitem').filter({hasText:'原生试听'}).getByRole('button',{name:'更多操作 原生试听',exact:true}).click();
 const download=page.getByRole('menuitem',{name:'下载 原生试听 试听',exact:true});assert.equal(await download.getAttribute('href'),'http://127.0.0.1:3101/api/voice/profiles/native/preview?download=1');
 const received=page.waitForEvent('download');await download.click();const file=await received;const contents=await readFile(await file.path());assert.equal(contents.subarray(0,4).toString(),'RIFF');
});

test('voice preview: timeout leaves a clear retry action instead of permanent loading', {timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();
 await page.addInitScript(()=>{const schedule=window.setTimeout.bind(window);window.setTimeout=(callback,delay,...args)=>schedule(callback,delay===45000?120:delay,...args)});
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles:[{id:'slow',label:'慢试听',provider:'dashscope',status:'ready',remote_voice_id:'slow',has_preview:true}],active:{}}}));let release;
 await page.route('**/api/voice/profiles/slow/preview',async r=>{await new Promise(resolve=>release=resolve);await r.fulfill({status:503,json:{error:'slow'}}).catch(()=>{});});
 await openStudio(page,url);await openStudioView(page,'声音库');await page.getByRole('button',{name:'试听 慢试听',exact:true}).click();await page.getByText('试听请求超时，请重试。',{exact:true}).waitFor();assert.equal(await page.locator('.voice-inline-error').getByRole('button',{name:'重试',exact:true}).isEnabled(),true);assert.equal(await page.getByRole('button',{name:'取消加载 慢试听',exact:true}).count(),0);release?.();
});
