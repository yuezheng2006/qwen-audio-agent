import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { browserFixture } from './browser-fixture.mjs';

test('client library: independent workspaces switch during slow requests and preserve drafts with safe persona examples', {timeout:90000}, async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:1280,height:800}});
 let state='slow',requests=0;const pending=[],writes=[];
 page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url());});
 await page.route('**/api/domain',async r=>{requests++; if(state==='slow')await new Promise(resolve=>pending.push(resolve)); if(state==='error')return r.fulfill({status:500,json:{error:'offline'}}); if(state==='disabled')return r.fulfill({status:404,json:{error:'disabled'}});return r.fulfill({json:{documents:[{id:'one',title:'书店活动手册',gist:'活动流程与报名信息',filename:'handbook.md'}]}}).catch(()=>{});});
 await page.goto(url);assert.equal(requests,0);await page.getByRole('button',{name:'对话',exact:true}).click();
 await page.getByLabel('对话输入').fill('保留对话草稿');
 const nav=name=>page.getByRole('button',{name,exact:true});
 await nav('资料').click();await page.getByText('正在读取资料…',{exact:true}).waitFor();
 assert.equal(await page.locator('.conversation-canvas').isVisible(),false);assert.equal(await page.locator('.session-inspector').isVisible(),false);
 const libraryClash=await page.evaluate(()=>{
  const header=document.querySelector('.app > header')
  const heading=document.querySelector('.library-heading h1')
  if(!header||!heading)return {ok:false}
  const headerBox=header.getBoundingClientRect()
  const title=heading.getBoundingClientRect()
  const actions=[...header.querySelectorAll('.session-action,.header-mic,.conversation-history-trigger')]
  return {
   ok:true,
   stacked:title.top>=headerBox.bottom-1,
   overlap:actions.some(el=>{const box=el.getBoundingClientRect();return box.bottom>title.top+1&&box.top<title.bottom})
  }
 })
 assert.equal(libraryClash.ok,true)
 assert.equal(libraryClash.stacked,true)
 assert.equal(libraryClash.overlap,false)
 for(const width of [320,390,768,1280]){ await page.setViewportSize({width,height:800});assert.equal(await page.locator('.workspace-library').evaluate(el=>el.scrollWidth<=el.clientWidth),true); }
 await nav('播客').click({timeout:1000});
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('保留声音工作台草稿');
 await nav('资料').click({timeout:1000});
 await nav('播客').click({timeout:1000});
 assert.equal(await page.getByRole('textbox',{name:'文稿',exact:true}).inputValue(),'保留声音工作台草稿');
 await nav('对话').click({timeout:1000});assert.equal(await page.getByLabel('对话输入').inputValue(),'保留对话草稿');
 state='error';pending.splice(0).forEach(resolve=>resolve());await nav('资料').click();await page.getByRole('alert').waitFor();
 await mkdir('/tmp/lingora-library-qa',{recursive:true});
 for(const mode of ['error','disabled','ready']){
  state=mode;await page.getByRole('button',{name:'刷新资料',exact:true}).click();
  await (mode==='error'?page.getByRole('alert'):mode==='disabled'?page.getByText('资料库功能未开启。',{exact:true}):page.getByText('书店活动手册',{exact:true})).waitFor();
  for(const width of [320,390,768,1280]){
   await page.setViewportSize({width,height:800});
   assert.equal(await page.locator('.workspace-library').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   await page.getByRole('button',{name:'刷新资料',exact:true}).scrollIntoViewIfNeeded();
   assert.equal(await page.getByRole('button',{name:'刷新资料',exact:true}).isVisible(),true);
   await page.locator('.workspace-library').evaluate(el=>el.scrollTop=0);
   assert.equal(await page.locator('.conversation-canvas').isVisible(),false);
   if(mode==='ready'&&(width===390||width===1280))await page.screenshot({path:`/tmp/lingora-library-qa/library-${width}x800.png`});
  }
 }
 await page.getByRole('button',{name:'用于对话',exact:true}).first().click();
 assert.equal(await nav('对话').getAttribute('aria-current'),'page');
 await page.waitForFunction(()=>document.querySelector('[aria-label="对话输入"]').value.includes('当前对话'));
 assert.match(await page.getByLabel('对话输入').inputValue(),/当前对话/);
 assert.deepEqual(writes,[]);
});
