import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { browserFixture } from './browser-fixture.mjs';

test('conversation history: switching preserves isolated drafts and deletion respects confirmation and active tasks', {timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}});
 await page.addInitScript(()=>localStorage.setItem('qwen-audio-agent.session','session-a'));
 let entries=[{id:'session-a',title:'阅读讨论：'+ '讨论一本书里的观点和人物，并且保留长标题查看能力。'.repeat(8),messageCount:4,updatedAt:Date.now()},{id:'session-b',title:'活动安排',messageCount:2,updatedAt:Date.now()}];let busy=true,deletes=0;
 await page.route('**/api/conversations',r=>r.fulfill({json:{conversations:entries}}));
 await page.route('**/api/conversations/*',r=>{deletes++;if(busy)return r.fulfill({status:409,json:{error:'conversation_has_active_tasks'}});const id=new URL(r.request().url()).pathname.split('/').pop();entries=entries.filter(x=>x.id!==id);return r.fulfill({json:{deleted:true,id,scope:'conversation_history'}});});
 await page.routeWebSocket('**/*',socket=>{
  const id=new URL(socket.url()).searchParams.get('sessionId');
  socket.onMessage(raw=>{const event=JSON.parse(raw);if(event.type==='session.hello')socket.send(JSON.stringify({type:'session.ready',event_id:'ready-'+id,request_event_id:event.event_id,protocol_version:'1.0.0',session_id:id,capabilities:['conversation.history']}));if(event.type==='conversation.history')socket.send(JSON.stringify({type:'conversation.history.result',event_id:'history-'+id,request_event_id:event.event_id,messages:['session-a','session-b'].includes(id)?[{id:'message-'+id,role:'user',content:id==='session-a'?'阅读旧消息':'活动旧消息'}]:[]}));});
 });
 await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();await page.getByText('阅读旧消息',{exact:true}).waitFor();const draft=page.getByLabel('对话输入');await draft.fill('会话A草稿');
 await page.locator('.multimodal-composer input[type=file]').setInputFiles({name:'A.txt',mimeType:'text/plain',buffer:Buffer.from('附件A')});
 await page.getByRole('button',{name:'移除附件',exact:true}).waitFor();
 const history=page.getByRole('button',{name:'历史会话',exact:true});
 await history.click();await page.getByRole('button',{name:/活动安排.*条消息/}).click();
 await page.getByText('活动旧消息',{exact:true}).waitFor();assert.equal(await page.getByText('阅读旧消息',{exact:true}).count(),0);
 assert.equal(await draft.inputValue(),'');assert.equal(await page.getByRole('button',{name:'移除附件',exact:true}).count(),0);await draft.fill('会话B草稿');
 await history.click();await page.getByRole('button',{name:/阅读讨论.*条消息/}).click();
 assert.equal(await draft.inputValue(),'会话A草稿');assert.equal(await page.getByRole('button',{name:'移除附件',exact:true}).count(),1);
 await history.click();await page.getByRole('button',{name:'删除会话 活动安排',exact:true}).click();await mkdir('/tmp/lingora-history-qa',{recursive:true});await page.screenshot({path:'/tmp/lingora-history-qa/delete-confirmation.png'});await page.getByRole('button',{name:'取消删除',exact:true}).click();assert.equal(deletes,0);
 await page.getByRole('button',{name:'删除会话 活动安排',exact:true}).click();await page.getByRole('button',{name:'确认删除会话',exact:true}).click();await page.getByRole('alert').getByText(/进行中的任务/).waitFor();
 busy=false;await page.getByRole('button',{name:'删除会话 活动安排',exact:true}).click();await page.getByRole('button',{name:'确认删除会话',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('[aria-label="删除会话 活动安排"]'));
 await page.keyboard.press('Escape');await mkdir('/tmp/lingora-history-qa',{recursive:true});
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:width===320?480:800});await page.locator('.messages').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`/tmp/lingora-history-qa/conversation-${width}.png`});await history.click();const panel=page.getByRole('dialog',{name:'历史会话',exact:true});assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);await page.screenshot({path:`/tmp/lingora-history-qa/history-${width}.png`});await page.keyboard.press('Escape');}
 await page.getByRole('button',{name:'新会话',exact:true}).click();assert.equal(await draft.inputValue(),'');assert.notEqual(await page.evaluate(()=>localStorage.getItem('qwen-audio-agent.session')),'session-a');
 for(const width of [320,1280]) {await page.setViewportSize({width,height:width===320?480:800});await page.getByRole('button',{name:'资料问答',exact:false}).scrollIntoViewIfNeeded();assert.equal(await page.getByRole('button',{name:'资料问答',exact:false}).isVisible(),true);await page.locator('.messages').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`/tmp/lingora-history-qa/home-${width}.png`});}
});

test('conversation history: callbacks from replaced transports cannot inject recovery, tasks, audio or errors', {timeout:90000}, async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();
 await page.route('**/shared/gateway-client-sdk.mjs*',route=>route.fulfill({contentType:'application/javascript',body:`export class GatewayClient { constructor(options){this.options=options;this.readyState=1;(window.testTransports ||= []).push(this)} start(){queueMicrotask(()=>this.options.onStatus({state:'connected'}))} stop(){} send(){} supports(){return false} }`}));
 await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();await page.waitForFunction(()=>window.testTransports?.length>=1);await page.getByLabel('对话输入').fill('旧草稿');
 const previous=await page.evaluate(()=>window.testTransports.length);await page.getByRole('button',{name:'新会话',exact:true}).click();await page.waitForFunction(count=>window.testTransports.length>count,previous);
 const phase=await page.locator('.conversation-audio').getAttribute('data-phase');
 await page.evaluate(index=>{const old=window.testTransports[index].options;old.onRecovery({messages:[{id:'stale',role:'user',content:'不能出现的旧会话'}],tasks:[]});old.onEvent({type:'error',message:'旧连接迟到错误'});old.onEvent({type:'audio',audio:'AAAA',responseId:'old'});old.onEvent({type:'agent.task.started',taskId:'stale-task',title:'旧任务'});old.onStatus({state:'unavailable'});old.onAction({type:'client.action.request',action:'旧操作'});},previous-1);
 assert.equal(await page.getByText('不能出现的旧会话',{exact:true}).count(),0);assert.equal(await page.getByText('旧连接迟到错误',{exact:true}).count(),0);assert.equal(await page.getByText('旧任务',{exact:true}).count(),0);assert.equal(await page.getByLabel('对话输入').inputValue(),'');
 assert.equal(await page.locator('.conversation-audio').getAttribute('data-phase'),phase);
});


test('conversation empty state: fresh and reset sessions keep the full title above the scroll boundary', {timeout:90000}, async t=>{
 const {browser,url}=await browserFixture(t);await mkdir('/tmp/lingora-empty-state-qa',{recursive:true});
 for(const width of [320,1280])for(const height of [640,800]){
  const page=await browser.newPage({viewport:{width,height}});await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
  const check=async()=>{
   await page.getByRole('region',{name:'对话示例',exact:true}).waitFor();
   const bounds=await page.evaluate(()=>{const messages=document.querySelector('.messages');const heading=document.querySelector('.agent-experience-examples');const m=messages.getBoundingClientRect(),h=heading.getBoundingClientRect();return {top:messages.scrollTop,hTop:h.top,hBottom:h.bottom,mTop:m.top,mBottom:m.bottom};});
   assert.equal(bounds.top,0);assert(bounds.hTop>=bounds.mTop&&bounds.hBottom<=bounds.mBottom,JSON.stringify(bounds));
  };
  await check();
  await page.getByRole('button',{name:'资料问答',exact:false}).scrollIntoViewIfNeeded();
  await page.getByRole('button',{name:'新会话',exact:true}).click();await check();
  await page.screenshot({path:`/tmp/lingora-empty-state-qa/empty-${width}x${height}.png`});await page.close();
 }
});
