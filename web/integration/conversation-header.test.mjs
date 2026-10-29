import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { browserFixture } from './browser-fixture.mjs';

test('client header: compact settings preserve default preference, identify voices and stay accessible at every width', {timeout:90000}, async t => {
 const {browser,url}=await browserFixture(t);
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const writes=[];let previewReads=0;
 page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url());});
 await page.route('**/api/health',r=>r.fulfill({json:{ok:true,backend:{kind:'acp',status:'ready',label:'本地 Agent',ok:true},realtimeProvider:'cascade',realtimeModel:'asr-streaming + long-language-model + streaming-tts-model',realtimeProviders:[{key:'cascade',label:'Cascade'},{key:'cascade',label:'默认'},{key:'dashscope',label:'Realtime',model:'realtime-selected-model'}]}}));
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{active:{voice:'remote-voice-123',provider:'qwen'},profiles:[{id:'wrong',label:'不应显示的音色',provider:'other',remote_voice_id:'remote-voice-123'},{id:'right',label:'清朗中文旁白',provider:'qwen',remote_voice_id:'remote-voice-123',has_preview:true}]}}));
 const wav=await readFile(new URL('../public/demos/lingora/media/voice-agent-demo.wav',import.meta.url));
 await page.route('**/api/voice/profiles/right/preview',r=>{previewReads++;return r.fulfill({contentType:'audio/wav',body:wav});});
 await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
 const trigger=page.getByRole('button',{name:'语音设置',exact:true});
 await trigger.getByText('级联对话',{exact:true}).waitFor();
 assert.equal(await trigger.getByText('清朗中文旁白',{exact:true}).count(),0);
 assert.equal(await trigger.getAttribute('title'),'清朗中文旁白 · 级联对话');
 assert.equal(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.realtimeProvider')),null);
 await mkdir('/tmp/lingora-header-qa',{recursive:true});
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:width===320?480:800});
  const box=await trigger.boundingBox();assert(box.x>=0&&box.x+box.width<=width);
  if(width===1280)await page.screenshot({path:'/tmp/lingora-header-qa/header-1280x800.png'});
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'语音设置',exact:true});await dialog.waitFor();
  const bounds=await dialog.boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=(width===320?480:800));
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.deepEqual(await page.getByLabel('选择前台语音引擎').locator('option').evaluateAll(els=>els.map(e=>e.value)),['cascade','dashscope']);
  if(width===390)await page.screenshot({path:'/tmp/lingora-header-qa/settings-390x800.png'});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='语音设置');
 }
 assert.equal(previewReads,0);
 await trigger.click();
 const settings=page.getByRole('dialog',{name:'语音设置',exact:true});
 assert.equal(await settings.getByText('对话模式、当前音色与模型详情').count(),0);
 assert.equal(await settings.getByText('声音库用于选择和管理音色。').count(),0);
 assert.equal(await settings.getByText('能力摘要不可用',{exact:true}).count(),0);
 assert.equal(await settings.getByRole('button',{name:'更换对话音色',exact:true}).count(),0);
  assert.equal(await settings.getByRole('option',{name:'清朗中文旁白',exact:true}).count(),1);
  assert.equal(await settings.locator('.header-voice-current').innerText(),'当前');
  const selectedChrome=await settings.getByRole('option',{name:'清朗中文旁白',exact:true}).evaluate(el=>{
    const row=getComputedStyle(el.closest('.header-voice-choice'));
    return {border:row.borderTopColor,weight:getComputedStyle(el).fontWeight};
  });
  assert.equal(selectedChrome.border,'rgb(201, 154, 168)');
  assert.ok(Number(selectedChrome.weight)>=600);
 await settings.getByRole('button',{name:'试听',exact:true}).click();
 await page.waitForFunction(()=>Number.isFinite(document.querySelector('audio[aria-label="当前音色缓存试听"]')?.duration));
 assert.equal(previewReads,1);
 await page.getByLabel('选择前台语音引擎').selectOption('dashscope');
 await page.getByRole('dialog').locator('.header-voice-empty').filter({hasText:'通义实时'}).waitFor();
 assert.equal(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.realtimeProvider')),'dashscope');
 await page.getByRole('dialog').getByText('连接',{exact:true}).click();
 await page.getByRole('dialog').getByText('realtime-selected-model',{exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog').getByText('asr-streaming + long-language-model + streaming-tts-model',{exact:true}).count(),0);
 await page.getByRole('button',{name:'跟随网关默认',exact:true}).click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.realtimeProvider')),null);
 await page.keyboard.press('Escape');
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{active:{voice:'unknown-custom-id',provider:'qwen'},profiles:[]}}));
 await trigger.click();
 await page.getByRole('dialog').getByText('自定义音色',{exact:true}).waitFor();
 await page.getByRole('dialog').getByText('连接',{exact:true}).click();
 await page.getByText('unknown-custom-id',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'试听',exact:true}).count(),0);
 await page.keyboard.press('Escape');
 await page.route('**/api/voice/profiles',r=>r.fulfill({status:503,json:{error:'offline'}}));
 await trigger.click();
 await page.getByRole('dialog').getByText('暂时无法读取音色',{exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog').getByText('unknown-custom-id',{exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'更换',exact:true}).count(),0);
 await page.keyboard.press('Escape');
 assert.equal(await page.getByRole('button',{name:'对话',exact:true}).getAttribute('aria-current'),'page');
 assert.equal(await page.locator('#studio-panel-gallery:not([hidden])').count(),0);
 assert.equal(await page.locator('.model-status').count(),0);
 for(const width of [320,390,1280]) {
  await page.setViewportSize({width,height:800});
  const header=page.locator('.app > header');
  const rail=page.locator('.app-rail');
  for(const label of ['首页','对话','资料'])assert.equal(await rail.getByRole('button',{name:label,exact:true}).count(),1);
  assert.equal(Math.round((await rail.boundingBox()).width),width<=860?width:64);
  assert.equal(await header.locator('.brand small').isVisible(),false);
  assert.equal(await header.locator('.status,.studio-connection').count(),0);
  assert.equal(await header.getByRole('button',{name:'新会话',exact:true}).isVisible(),true);
  assert.equal(await header.getByRole('button',{name:'开启麦克风',exact:true}).isVisible(),true);
  assert.equal(await header.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.screenshot({path:`/tmp/lingora-header-qa/studio-header-${width}x800.png`});
 }
 await trigger.click();
 await page.getByRole('dialog',{name:'语音设置',exact:true}).waitFor();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'对话',exact:true}).click();
 await trigger.waitFor();
 assert.deepEqual(writes,[]);
});

test('client header: settings portrait stays inside the voice row', {timeout:90000}, async t => {
 const {browser,url}=await browserFixture(t);
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.route('**/api/health',r=>r.fulfill({json:{ok:true,backend:{kind:'acp',status:'ready',label:'Claude Code',ok:true},realtimeProvider:'cascade',realtimeProviders:[{key:'cascade',label:'级联对话'}]}}));
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{active:{voice:'zhao',provider:'qwen'},profiles:[{id:'zhao',label:'赵本山·降噪',provider:'qwen',remote_voice_id:'zhao'}]}}));
 await page.goto(url);await page.getByRole('button',{name:'对话',exact:true}).click();
 await page.getByRole('button',{name:'语音设置',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'语音设置',exact:true});
 await dialog.waitFor();
 const avatar=dialog.locator('.header-voice-choice .voice-avatar');
 await avatar.waitFor();
 const measure=await avatar.evaluate(el=>{
  const img=el.querySelector('img');
  const a=el.getBoundingClientRect();
  const i=img.getBoundingClientRect();
  const row=el.closest('.header-voice-choice').getBoundingClientRect();
  const panel=el.closest('[role=dialog]').getBoundingClientRect();
  const sections=[...el.closest('.conversation-settings-panel').querySelectorAll('.header-settings-section')];
  const conn=sections.at(-1).getBoundingClientRect();
  return {
   aw:Math.round(a.width),ah:Math.round(a.height),
   imgInAvatar:i.left>=a.left-0.5&&i.right<=a.right+0.5&&i.top>=a.top-0.5&&i.bottom<=a.bottom+0.5,
   avatarInRow:a.bottom<=row.bottom+0.5&&a.right<=row.right+0.5,
   noOverlapConn:a.bottom<=conn.top+0.5,
   inPanel:i.right<=panel.right+0.5&&i.bottom<=panel.bottom+0.5,
  };
 });
 assert.equal(measure.aw,36);
 assert.equal(measure.ah,36);
 assert.equal(measure.imgInAvatar,true);
 assert.equal(measure.avatarInRow,true);
 assert.equal(measure.noOverlapConn,true);
 assert.equal(measure.inPanel,true);
 assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
});

test('client header: picking a voice stays in settings and does not open the library', {timeout:90000}, async t => {
 const {browser,url}=await browserFixture(t);
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 let confirmed='';
 let activeVoice='zhao';
 await page.route('**/api/health',r=>r.fulfill({json:{ok:true,backend:{kind:'acp',status:'ready',label:'本地 Agent',ok:true},realtimeProvider:'cascade',realtimeProviders:[{key:'cascade',label:'级联对话'}]}}));
 await page.route('**/api/voice/confirm',async r=>{
  confirmed=r.request().postDataJSON()?.profile_id||'';
  if(confirmed==='liu') activeVoice='liu';
  return r.fulfill({json:{applied_to:'new_sessions',voice_selection:{voice:'liu',provider:'qwen'}}});
 });
 await page.route('**/api/voice/profiles',r=>r.fulfill({json:{active:{voice:activeVoice,provider:'qwen'},profiles:[
  {id:'zhao',label:'赵本山·降噪',provider:'qwen',remote_voice_id:'zhao'},
  {id:'liu',label:'刘震云·北大·降噪',provider:'qwen',remote_voice_id:'liu'},
 ]}}));
 await page.goto(url);await page.getByRole('button',{name:'对话',exact:true}).click();
 await page.getByRole('button',{name:'语音设置',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'语音设置',exact:true});
 await dialog.getByRole('option',{name:'赵本山',exact:true}).waitFor();
 const posted=page.waitForRequest(r=>r.url().includes('/api/voice/confirm')&&r.method()==='POST');
 await dialog.getByRole('option',{name:'刘震云',exact:true}).click();
 await page.getByRole('button',{name:'确认切换并开新会话',exact:true}).click();
 await posted;
  assert.equal(confirmed,'liu');
  await page.waitForFunction(()=>[...document.querySelectorAll('[role=dialog] [role=option]')].some(el=>el.textContent.includes('刘震云')&&el.getAttribute('aria-selected')==='true'));
  assert.deepEqual(await dialog.locator('[role=option]').evaluateAll(els=>els.map(el=>({
    name:el.querySelector('span')?.textContent,
    selected:el.getAttribute('aria-selected')==='true',
    current:Boolean(el.querySelector('.header-voice-current')),
  }))), [
    {name:'赵本山',selected:false,current:false},
    {name:'刘震云',selected:true,current:true},
  ]);
 assert.equal(await dialog.isVisible(),true);
 assert.equal(await page.locator('#studio-panel-gallery:not([hidden])').count(),0);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('.messages article:not(.user):not(.companion) label').evaluateAll(els=>els.map(el=>el.textContent.trim())).then(names=>names.every(name=>name==='刘震云'||name==='助手')),true);
});
