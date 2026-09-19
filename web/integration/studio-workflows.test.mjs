import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { browserFixture, openStudioView, visibleStudioHistory } from './browser-fixture.mjs'

const profiles=[{id:'narrator',label:'清晰旁白',provider:'dashscope',status:'ready',remote_voice_id:'remote-narrator'},{id:'guest',label:'温暖角色',provider:'dashscope',status:'confirmed',remote_voice_id:'remote-guest'}]
async function setup(t){const {browser,url}=await browserFixture(t);const page=await browser.newPage();await page.route('**/api/voice/profiles',r=>r.fulfill({json:{profiles,active:{}}}));await page.route('**/api/voice/capabilities',r=>r.fulfill({json:{providers:[{id:'dashscope',can_design:true,design_configured:true,can_clone:true,clone_configured:true}]}}));await page.route('**/api/content/books',r=>r.fulfill({json:{books:[],cursors:[]}}));await page.goto(url);return {page,url}}

test('studio workflows: topic-to-show generation preserves hosts and can render an edited script',{timeout:90000},async t=>{
 const {page}=await setup(t);const podcasts=[];const stories=[];let fail=true;const wav=await readFile(new URL('../public/demos/lingora/media/voice-agent-demo.wav',import.meta.url))
 await page.route('**/api/voice/podcast',r=>{podcasts.push(r.request().postDataJSON());return r.fulfill(fail?{status:503,json:{error:'故事引擎暂不可用，请重试'}}:{json:{title:'书店',audio_base64:wav.toString('base64'),report:{speaker_count:2,provider_request_count:2},segments:[{speaker:'清晰旁白',text:'清晨，书店的门打开了。',profile_id:'narrator'},{speaker:'温暖角色',text:'你好，我来参加今天的活动。',profile_id:'guest'}]}})})
 await page.route('**/api/voice/story',r=>{stories.push(r.request().postDataJSON());return r.fulfill({json:{audio_base64:wav.toString('base64'),report:{speaker_count:2,provider_request_count:2}}})})
 await openStudioView(page,'故事');await page.getByLabel('主持 1 音色').selectOption('narrator',{force:true});await page.getByLabel('主持 2 音色').selectOption('guest',{force:true});await page.getByLabel('话题').fill('书店清晨的活动')
 const generate=page.getByRole('button',{name:'生成节目',exact:true});assert.equal(podcasts.length,0);await generate.click();await page.getByText('故事引擎暂不可用，请重试',{exact:true}).waitFor();assert.equal(await page.getByLabel('话题').inputValue(),'书店清晨的活动')
 await openStudioView(page,'声音设计');await openStudioView(page,'故事');assert.equal(await page.getByLabel('主持 1 音色').inputValue(),'narrator');fail=false;await generate.click();const downloadLink=page.getByRole('link',{name:'下载故事音频',exact:true});await downloadLink.waitFor();assert.deepEqual(podcasts[1],{topic:'书店清晨的活动',requirements:'',mode:'quick',speakers:[{speaker:'清晰旁白',profile_id:'narrator'},{speaker:'温暖角色',profile_id:'guest'}]})
 await page.getByRole('button',{name:'上移第 2 段',exact:true}).click();assert.equal(await page.getByLabel('第 1 段角色').inputValue(),'温暖角色');assert.equal(await page.getByLabel('第 1 段音色').inputValue(),'guest');await page.getByRole('button',{name:'按文稿合成',exact:true}).click();await page.locator('.story-body .studio-generate-button:not([disabled])').waitFor();assert.deepEqual(stories[0],{segments:[{speaker:'温暖角色',text:'你好，我来参加今天的活动。',profile_id:'guest'},{speaker:'清晰旁白',text:'清晨，书店的门打开了。',profile_id:'narrator'}]})
 const pending=page.waitForEvent('download');await downloadLink.click();const stream=await(await pending).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.equal(Buffer.concat(chunks).subarray(0,4).toString(),'RIFF');assert.equal(podcasts.length,2);await page.getByLabel('第 1 段文本').fill('这是修改后的新台词。');await page.getByText('上次生成结果',{exact:true}).waitFor();assert.equal(stories.length,1)
})

test('studio workflows: five creation pages keep their primary controls reachable on short narrow screens',{timeout:120000},async t=>{
 const {page}=await setup(t);const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));const writes=[];page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url())})
 const issues=[];const cases=[['声音设计','生成并保存音色'],['声音克隆','开始提取音色'],['故事','生成节目'],['有声读物','导入粘贴'],['转录与字幕','开始转录']]
 await mkdir('/tmp/lingora-creation-workflows-qa',{recursive:true})
 for(const [width,height] of [[320,560],[390,560],[768,560],[1280,650]]){
  await page.setViewportSize({width,height})
  for(const [view,action] of cases){await openStudioView(page,view);if(view==='有声读物')await page.getByRole('tablist',{name:'有声读物功能'}).getByRole('tab',{name:'导入',exact:true}).click()
   const button=page.getByRole('button',{name:action,exact:true});await button.scrollIntoViewIfNeeded();assert.equal(await button.isVisible(),true)
   const bounds=await button.evaluate(el=>{const r=el.getBoundingClientRect(),rail=document.querySelector('.app-rail')?.getBoundingClientRect(),safeBottom=rail?.top>innerHeight/2?rail.top:innerHeight;return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,safeBottom,viewport:innerWidth}});if(!(bounds.top>=0&&bounds.bottom<=bounds.safeBottom+.5&&bounds.left>=0&&bounds.right<=width+.5))issues.push({view,width,...bounds})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`${view} ${width} horizontal overflow`)
   if(view==='故事'){const tools=await page.getByRole('button',{name:/^(上移第|下移第|删除第)/}).evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect(),parent=el.closest('article').getBoundingClientRect();return {name:el.getAttribute('aria-label'),contained:r.left>=parent.left&&r.right<=parent.right+.5&&r.top>=parent.top&&r.bottom<=parent.bottom+.5}}));for(const tool of tools)if(!tool.contained)issues.push({view,width,tool})}
   assert.equal(await page.locator('.voice-studio-header').count(),0)
   await page.screenshot({path:`/tmp/lingora-creation-workflows-qa/${view}-${width}.png`})
  }
 }
 assert.deepEqual(issues,[]);assert.deepEqual(writes,[]);assert.deepEqual(pageErrors,[])
})

test('studio transcription: dropping and removing a local sample never uploads before explicit submission',{timeout:60000},async t=>{
 const {page}=await setup(t);const writes=[];page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url())});await openStudioView(page,'转录与字幕')
 const input=page.getByLabel('选择转录媒体',{exact:true});await input.evaluate(el=>{const data=new DataTransfer();data.items.add(new File(['isolated sample'],'拖入样本.wav',{type:'audio/wav'}));el.closest('label').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}))})
 await page.getByText('拖入样本.wav',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'开始转录',exact:true}).isEnabled(),true);assert.deepEqual(writes,[])
 await page.getByRole('button',{name:'移除素材',exact:true}).click();assert.equal(await page.getByRole('button',{name:'开始转录',exact:true}).isDisabled(),true)
 await input.setInputFiles({name:'重新选择.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('isolated selected sample')});await page.getByText('重新选择.mp3',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'开始转录',exact:true}).isEnabled(),true);assert.deepEqual(writes,[])
})

test('studio story projects: export retains role voice links and import requires confirmation without generating audio',{timeout:90000},async t=>{
 const {page}=await setup(t);const writes=[];page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url())}); await openStudioView(page,'故事')
 await page.getByRole('button',{name:'编辑文稿',exact:true}).click()
 await page.getByLabel('第 1 段角色').fill('主角');await page.getByLabel('第 1 段文本').fill('这是必须保留的原始文稿。');await page.getByLabel('第 1 段音色').selectOption('narrator',{force:true})
 const pending=page.waitForEvent('download');await page.getByRole('button',{name:'导出项目',exact:true}).click();const stream=await(await pending).createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const project=JSON.parse(Buffer.concat(chunks).toString());assert.deepEqual(project.segments[0],{speaker:'主角',text:'这是必须保留的原始文稿。',profileId:'narrator'})
 const input=page.getByLabel('导入故事项目',{exact:true});await input.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{invalid')});await page.getByText('无法读取故事项目，请选择从聆界导出的 JSON 文件。',{exact:true}).waitFor();assert.equal(await page.getByLabel('第 1 段文本').inputValue(),'这是必须保留的原始文稿。')
 const file={name:'project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...project,segments:[{speaker:'导入角色',text:'载入后的台词。',profileId:'guest'}]}))};await input.setInputFiles(file);await page.getByRole('region',{name:'确认导入故事项目'}).waitFor();assert.equal(await page.getByLabel('第 1 段角色').inputValue(),'主角');await page.getByRole('button',{name:'取消导入',exact:true}).click();assert.equal(await page.getByLabel('第 1 段角色').inputValue(),'主角')
 await input.setInputFiles(file);await page.getByRole('button',{name:'替换当前草稿',exact:true}).click();assert.equal(await page.getByLabel('第 1 段角色').inputValue(),'导入角色');assert.equal(await page.getByLabel('第 1 段音色').inputValue(),'guest');assert.equal(await page.getByLabel('第 1 段文本').inputValue(),'载入后的台词。');assert.equal(await page.getByLabel('第 2 段文本').count(),0);assert.deepEqual(writes,[])
})

test('studio generation history can view delete and retry speak and story records',{timeout:90000},async t=>{
 const {page}=await setup(t)
 const wav=await readFile(new URL('../public/demos/lingora/media/voice-agent-demo.wav',import.meta.url))
 const narrate=[]
 const stories=[]
 const podcasts=[]
 await page.route('**/api/voice/narrate',r=>{narrate.push(r.request().postDataJSON());return r.fulfill({json:{audio_base64:wav.toString('base64')}})})
 await page.route('**/api/voice/story',r=>{stories.push(r.request().postDataJSON());return r.fulfill({json:{audio_base64:wav.toString('base64'),report:{speaker_count:2}}})})
 await page.route('**/api/voice/podcast',r=>{podcasts.push(r.request().postDataJSON());return r.fulfill({json:{title:'巷口',audio_base64:wav.toString('base64'),report:{speaker_count:2},segments:[{speaker:'旁白',text:'巷口的灯亮了。',profile_id:'narrator'},{speaker:'角色 A',text:'你来得正好。',profile_id:'guest'}]}})})
 await page.setViewportSize({width:1280,height:720})
 await openStudioView(page,'合成')
 await page.locator('.studio-voice-option').first().click()
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('第一次合成文稿。')
 await page.getByRole('button',{name:'生成音频',exact:true}).click()
 await visibleStudioHistory(page).first().waitFor()
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('被改掉的文稿')
 await visibleStudioHistory(page).getByRole('button',{name:'查看',exact:true}).click()
 assert.equal(await page.getByRole('textbox',{name:'文稿',exact:true}).inputValue(),'第一次合成文稿。')
 await page.getByRole('textbox',{name:'文稿',exact:true}).fill('被改掉的文稿')
 await visibleStudioHistory(page).getByRole('button',{name:'重试',exact:true}).click()
 await page.waitForFunction(count=>document.querySelectorAll('.podcast-stage > :not([hidden]) .studio-history-item').length===count,2)
 assert.equal(narrate.length,2)
 assert.equal(narrate[1].text,'第一次合成文稿。')
 await visibleStudioHistory(page).nth(0).getByRole('button',{name:'删除',exact:true}).click()
 await page.waitForFunction(count=>document.querySelectorAll('.podcast-stage > :not([hidden]) .studio-history-item').length===count,1)

 await openStudioView(page,'故事')
 assert.equal(await visibleStudioHistory(page).count(),0)
 await page.getByLabel('主持 1 音色').selectOption('narrator',{force:true})
 await page.getByLabel('主持 2 音色').selectOption('guest',{force:true})
 await page.getByLabel('话题').fill('巷口的灯亮了。')
 await page.getByRole('button',{name:'生成节目',exact:true}).click()
 await page.getByRole('link',{name:'下载故事音频',exact:true}).waitFor()
 const storyItem=visibleStudioHistory(page).filter({hasText:'播客'}).first()
 await storyItem.waitFor()
 await storyItem.getByRole('button',{name:'查看',exact:true}).click()
 await page.getByLabel('第 2 段文本').fill('改掉了')
 await visibleStudioHistory(page).filter({hasText:'播客'}).first().getByRole('button',{name:'查看',exact:true}).click()
 assert.equal(await page.getByLabel('第 2 段文本').inputValue(),'你来得正好。')
 await visibleStudioHistory(page).filter({hasText:'播客'}).first().getByRole('button',{name:'重试',exact:true}).click()
 await page.locator('.story-body .studio-generate-button:not([disabled])').waitFor()
 assert.equal(podcasts.length,1)
 assert.equal(stories.length,1)
 assert.deepEqual(stories[0].segments,[{speaker:'旁白',text:'巷口的灯亮了。',profile_id:'narrator'},{speaker:'角色 A',text:'你来得正好。',profile_id:'guest'}])
 const beforeDelete=await visibleStudioHistory(page).count()
 await visibleStudioHistory(page).filter({hasText:'播客'}).first().getByRole('button',{name:'删除',exact:true}).click()
 await page.waitForFunction(count=>document.querySelectorAll('.podcast-stage > :not([hidden]) .studio-history-item').length===count,beforeDelete-1)
})

test('studio podcast script list scrolls while generate stays in view',{timeout:60000},async t=>{
 const {page}=await setup(t)
 await page.setViewportSize({width:1280,height:720})
 await openStudioView(page,'故事')
 await page.getByRole('button',{name:'编辑文稿',exact:true}).click()
 const add=page.getByRole('button',{name:'添加段落',exact:true})
 for(let index=0;index<10;index+=1) await add.click()
 await page.getByLabel('第 12 段文本').waitFor()
 const scroll=await page.locator('.podcast-script-body .story-segments').evaluate(el=>({scrollHeight:el.scrollHeight,clientHeight:el.clientHeight}))
 assert.ok(scroll.scrollHeight>scroll.clientHeight,JSON.stringify(scroll))
 const last=page.getByLabel('第 12 段文本')
 assert.equal(await last.evaluate(el=>{const r=el.getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0}),false)
 await last.evaluate(el=>el.scrollIntoView({block:'nearest'}))
 assert.equal(await last.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),true)
 const generate=page.getByRole('button',{name:'生成节目',exact:true})
 const bounds=await generate.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,visible:r.top>=0&&r.bottom<=innerHeight}})
 assert.equal(bounds.visible,true,JSON.stringify(bounds))
})
