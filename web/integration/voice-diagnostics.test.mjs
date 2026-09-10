import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'

const entries=[
 {id:'asr-1',at:'2026-09-08T10:00:00.000Z',level:'info',category:'asr',stage:'final',durationMs:125,sessionId:'session-one',responseId:'response-one',message:'识别阶段完成',origin:'gateway'},
 {id:'tts-error',at:'2026-09-08T10:00:01.000Z',level:'error',category:'tts',stage:'first_audio',durationMs:null,sessionId:'session-two',responseId:'response-two',message:'声音输出暂不可用',origin:'gateway'},
 {id:'llm-warning',at:'2026-09-08T10:00:02.000Z',level:'warn',category:'llm',stage:'first_token',durationMs:1200,sessionId:'session-one',responseId:'response-three',message:'模型回复耗时较长',origin:'gateway'},
]

test('voice diagnostics: actual settings entry filters copies and exports only current safe records across narrow layouts',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage({viewport:{width:768,height:560}});let reads=0
 await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedDiagnostics=text}}}))
 await page.route('**/api/diagnostics/voice',r=>{reads++;return r.fulfill({json:{entries}})})
 await page.goto(url);assert.equal(reads,0);await page.getByRole('button',{name:'设置',exact:true}).click();assert.equal(reads,0);await page.getByRole('button',{name:'日志',exact:true}).click()
 const panel=page.getByRole('region',{name:'语音诊断日志',exact:true});await panel.getByText('声音输出暂不可用',{exact:true}).waitFor();assert.equal(await panel.getByText('未采集',{exact:true}).count(),1);assert.equal(await panel.getByText('125 毫秒',{exact:true}).count(),1)
 await panel.getByLabel('日志级别').selectOption('error');await panel.getByLabel('日志阶段').selectOption('tts');await panel.getByLabel('搜索日志').fill('session-two');assert.equal(await panel.locator('.diagnostic-row').count(),1)
 await panel.getByRole('button',{name:'复制',exact:true}).click();assert.deepEqual((await page.evaluate(()=>JSON.parse(window.copiedDiagnostics))).entries,[entries[1]])
 const pending=page.waitForEvent('download');await panel.getByRole('button',{name:'导出',exact:true}).click();const download=await pending;const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const exported=JSON.parse(Buffer.concat(chunks).toString());assert.deepEqual(exported.entries,[entries[1]]);assert.doesNotMatch(JSON.stringify(exported),/识别阶段完成|模型回复耗时较长/)
 await mkdir('/tmp/lingora-diagnostics-qa',{recursive:true});for(const width of [768,390]){await page.setViewportSize({width,height:560});assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await panel.locator('.diagnostic-row').scrollIntoViewIfNeeded();await page.screenshot({path:`/tmp/lingora-diagnostics-qa/logs-${width}x560.png`})}
 await panel.getByLabel('搜索日志').fill('不存在的响应');await panel.getByText('没有符合筛选条件的记录。',{exact:true}).waitFor();assert.equal(await panel.getByRole('button',{name:'导出',exact:true}).isDisabled(),true)
})

test('voice diagnostics: pause and inactive views stop polling while offline retry retains records and empty state never invents timings',{timeout:90000},async t=>{
 const {browser,url}=await browserFixture(t);const page=await browser.newPage();let reads=0;let state='ready'
 await page.clock.install()
 await page.route('**/api/diagnostics/voice',r=>{reads++;return r.fulfill(state==='offline'?{status:503,json:{error:'offline'}}:{json:{entries:state==='empty'?[]:entries}})})
 await page.goto(url);await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('button',{name:'日志',exact:true}).click();const panel=page.getByRole('region',{name:'语音诊断日志',exact:true});await panel.getByText('识别阶段完成',{exact:true}).waitFor()
 await panel.getByRole('button',{name:'暂停',exact:true}).click();const pausedReads=reads;await page.clock.runFor(6500);assert.equal(reads,pausedReads)
 await panel.getByRole('button',{name:'继续',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.diagnostic-state')?.textContent.includes('实时更新'));assert.ok(reads>pausedReads)
 state='offline';await panel.getByRole('button',{name:'刷新',exact:true}).click();await panel.getByRole('alert').waitFor();assert.equal(await panel.locator('.diagnostic-row').count(),3)
 state='ready';await panel.getByRole('button',{name:'刷新',exact:true}).click();await panel.getByRole('alert').waitFor({state:'hidden'});assert.equal(await panel.locator('.diagnostic-row').count(),3)
 await page.getByRole('button',{name:'外观',exact:true}).click();const inactiveReads=reads;await page.clock.runFor(6500);assert.equal(reads,inactiveReads)
 state='empty';await page.getByRole('button',{name:'日志',exact:true}).click();await panel.getByText('还没有语音诊断记录。开始一次语音对话后，可在这里查看各阶段耗时。',{exact:true}).waitFor();assert.equal(await panel.locator('.diagnostic-duration').count(),0);assert.equal(await panel.getByRole('button',{name:'复制',exact:true}).isDisabled(),true)
})
