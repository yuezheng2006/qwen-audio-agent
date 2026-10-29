import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture, openStudioView } from './browser-fixture.mjs'

test('studio mounted singing: explicit cloud failure preserves draft across navigation and retry completes without changing dialogue voice', {timeout:90000}, async t => {
  const {browser,url}=await browserFixture(t)
  const page=await browser.newPage({viewport:{width:390,height:560}})
  const writes=[]
  let reject=true
  await page.route('**/api/singing/capabilities',r=>r.fulfill({json:{providers:[{id:'minimax-music',mode:'generate',configured:true,available:false,reason:'需要音乐生成权限，按服务规则计费'}]}}))
  await page.route('**/api/singing/jobs',r=>r.fulfill(reject?{status:503,json:{error:'隔离测试：服务暂不可用'}}:{json:{job:{id:'mounted-song',mode:'generate',provider:'minimax-music',status:'completed',outputs:[{index:0,title:'隔离歌曲',ext:'mp3',output_url:'/api/singing/jobs/mounted-song/output?index=0'}]}}}))
  page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push({url:new URL(r.url()).pathname,body:r.postDataJSON()})})
  await page.goto(url)
  await openStudioView(page,'歌曲创作')
  await page.getByLabel('歌曲歌词').fill('让清晨的光照进窗台')
  await page.getByLabel('歌曲风格').fill('温暖中文民谣')
  const submit=page.getByRole('button',{name:'开始创作歌曲',exact:true})
  await mkdir('/tmp/lingora-vertical-mounted-qa',{recursive:true})
  for(const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:560})
    if(width>=768){
      const firstScreen=await submit.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const rail=document.querySelector('.app-rail')?.getBoundingClientRect()
        const safeBottom=rail?.top>innerHeight/2?rail.top:innerHeight
        const scrolling=[document.scrollingElement,document.querySelector('.voice-studio-drawer'),document.querySelector('.voice-studio-panel')].map(node=>({class:node?.className||node?.tagName,top:node?.scrollTop||0}))
        return {top:r.top,bottom:r.bottom,safeBottom,scrolling}
      })
      assert.ok(firstScreen.top>=0&&firstScreen.bottom<=firstScreen.safeBottom+1,JSON.stringify({width,firstScreen}))
      assert.ok(firstScreen.scrolling.every(item=>item.top===0),JSON.stringify({width,firstScreen}))
    }
    await submit.scrollIntoViewIfNeeded()
    const position=await submit.evaluate(el=>{const r=el.getBoundingClientRect(),rail=document.querySelector('.app-rail')?.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,safeBottom:rail?.top>innerHeight/2?rail.top:innerHeight,hit:el===hit||el.contains(hit),overflow:document.documentElement.scrollWidth>innerWidth+1}})
    assert.equal(position.overflow,false,JSON.stringify({width,position}))
    assert.ok(position.hit&&position.top>=0&&position.bottom<=position.safeBottom+1&&position.left>=0&&position.right<=width+1,JSON.stringify({width,position}))
    await page.screenshot({path:`/tmp/lingora-vertical-mounted-qa/singing-${width}.png`})
  }
  assert.deepEqual(writes,[])
  await submit.click()
  await page.getByRole('alert').filter({hasText:'隔离测试：服务暂不可用'}).waitFor()
  await openStudioView(page,'合成')
  await openStudioView(page,'歌曲创作')
  assert.equal(await page.getByLabel('歌曲歌词').inputValue(),'让清晨的光照进窗台')
  assert.equal(await page.getByLabel('歌曲风格').inputValue(),'温暖中文民谣')
  reject=false
  await submit.click()
  await page.getByText('歌曲已完成',{exact:true}).waitFor()
  assert.equal(writes.length,2)
  for(const write of writes){assert.equal(write.url,'/api/singing/jobs');assert.deepEqual(write.body,{mode:'generate',provider:'minimax-music',lyrics:'让清晨的光照进窗台',prompt:'温暖中文民谣'})}
})

test('studio mounted dubbing: selected media and primary action fit four short viewports without automatic uploads', {timeout:90000}, async t => {
  const {browser,url}=await browserFixture(t)
  const page=await browser.newPage()
  const writes=[]
  page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))writes.push(r.url())})
  await page.goto(url)
  await openStudioView(page,'视频配音')
  await page.getByLabel('选择配音媒体').setInputFiles({name:'隔离视频素材.wav',mimeType:'audio/wav',buffer:Buffer.from('not uploaded until submit')})
  const submit=page.getByRole('button',{name:'开始配音',exact:true})
  await mkdir('/tmp/lingora-vertical-mounted-qa',{recursive:true})
  for(const width of [320,390,768,1280]) {
    await page.setViewportSize({width,height:560})
    await submit.scrollIntoViewIfNeeded()
    const result=await submit.evaluate(el=>{const r=el.getBoundingClientRect(),rail=document.querySelector('.app-rail')?.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,safeBottom:rail?.top>innerHeight/2?rail.top:innerHeight,hit:el===hit||el.contains(hit),overflow:document.documentElement.scrollWidth>innerWidth+1}})
    assert.equal(result.overflow,false,JSON.stringify({width,result}))
    assert.ok(result.hit&&result.top>=0&&result.bottom<=result.safeBottom+1&&result.left>=0&&result.right<=width+1,JSON.stringify({width,result}))
    assert.equal(await submit.isEnabled(),true)
    await page.screenshot({path:`/tmp/lingora-vertical-mounted-qa/dubbing-${width}.png`})
  }
  await openStudioView(page,'合成')
  await openStudioView(page,'视频配音')
  assert.equal(await submit.isEnabled(),true)
  assert.deepEqual(writes,[])
})

test('studio mounted library: successful mutations report refresh failure without offering duplicate deletion', {timeout:90000}, async t => {
  const {browser,url}=await browserFixture(t);const page=await browser.newPage();let stale=false;const mutations=[]
  await page.route('**/api/voice/profiles',r=>r.fulfill(stale?{status:503,json:{error:'刷新失败'}}:{json:{profiles:[{id:'saved',label:'保留旁白',provider:'dashscope',status:'ready',remote_voice_id:'saved'},{id:'remove',label:'待删样本',provider:'dashscope',status:'ready',remote_voice_id:'remove'}],active:{}}}))
  await page.route('**/api/voice/confirm',r=>{mutations.push('confirm');stale=true;return r.fulfill({json:{applied_to:'new_sessions',reconnect_required:true,realtime_provider:'cascade',voice_selection:{provider:'dashscope',voice:'saved',model:'test'}}})})
  await page.route('**/api/voice/profiles/remove',r=>{mutations.push('delete');return r.fulfill({json:{ok:true}})})
  await page.goto(url);await openStudioView(page,'声音库')
  await page.getByRole('listitem').filter({hasText:'保留旁白'}).getByRole('button',{name:'设为对话音色',exact:true}).click()
  await page.getByRole('button',{name:'确认切换并开新会话',exact:true}).click()
  // Confirming a voice now opens a fresh conversation; revisit the retained library.
  await page.getByRole('textbox',{name:'对话输入',exact:true}).waitFor()
  await openStudioView(page,'声音库')
  await page.getByRole('status').filter({hasText:'刷新失败'}).waitFor({timeout:20000})
  assert.deepEqual(mutations,['confirm'])
  await page.getByRole('button',{name:'更多操作 待删样本',exact:true}).click();await page.getByRole('menuitem',{name:'删除 待删样本',exact:true}).click();await page.getByRole('button',{name:'确认删除音色',exact:true}).click()
  await page.getByText('音色已删除，但列表刷新失败；请刷新列表，不必重复删除。',{exact:true}).waitFor()
  assert.equal(await page.getByRole('listitem').filter({hasText:'待删样本'}).count(),0)
  assert.deepEqual(mutations,['confirm','delete'])
})

test('studio mounted dubbing: completed output survives a failed replacement and late polling cannot revive cancellation', {timeout:90000}, async t => {
  const {browser,url}=await browserFixture(t);const page=await browser.newPage();let attempts=0;let releasePoll;let pollSeenResolve;const pollSeen=new Promise(resolve=>pollSeenResolve=resolve);t.after(()=>releasePoll?.())
  await page.route('**/api/media/assets',r=>r.fulfill({json:{source_ref:'/isolated/sample.wav'}}))
  await page.route('**/api/media/jobs',r=>{attempts++;return r.fulfill(attempts===2?{status:503,json:{error:'替换提交失败'}}:{json:{job:{id:attempts===1?'complete':'cancel-me',status:attempts===1?'completed':'running'}}})})
  await page.route('**/api/media/jobs/complete/output',r=>r.fulfill({contentType:'audio/wav',body:Buffer.from('RIFF-isolated-result')}))
  await page.route('**/api/media/jobs/cancel-me',async r=>{pollSeenResolve();await new Promise(resolve=>releasePoll=resolve);await r.fulfill({json:{job:{id:'cancel-me',status:'completed'}}}).catch(()=>{})})
  await page.route('**/api/media/jobs/cancel-me/cancel',r=>r.fulfill({json:{job:{id:'cancel-me',status:'cancelled'}}}))
  await page.goto(url);await openStudioView(page,'视频配音')
  await page.getByLabel('选择配音媒体').setInputFiles({name:'first.wav',mimeType:'audio/wav',buffer:Buffer.from('isolated')})
  const submit=page.getByRole('button',{name:'开始配音',exact:true});await submit.click()
  const download=page.getByRole('link',{name:'下载配音结果',exact:true});await download.waitFor();const original=await download.getAttribute('href')
  await page.getByLabel('选择配音媒体').setInputFiles({name:'replacement.wav',mimeType:'audio/wav',buffer:Buffer.from('replacement')});await submit.click();await page.getByText('替换提交失败',{exact:true}).waitFor();assert.equal(await download.getAttribute('href'),original)
  await submit.click();await pollSeen;await page.getByRole('button',{name:'取消配音任务',exact:true}).click();await page.getByText('配音已取消',{exact:true}).waitFor();releasePoll();await page.waitForTimeout(150)
  assert.equal(await page.getByText('配音已取消',{exact:true}).isVisible(),true)
  assert.equal(await download.getAttribute('href'),original);await page.getByText(/上次已完成的配音结果/).waitFor()
})
