import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { browserFixture } from '../../web/integration/browser-fixture.mjs'
async function openStudio(page, url) {
  await page.route('**/study-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    const { default: TranscriptionPanel } = await import('/src/TranscriptionPanel.jsx');
    import '/src/styles.css';
    import '/src/studio-workbench.css';
    import '/src/clone-story.css';
    import '/src/ui-controls.css';
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    const root = ReactDOM.createRoot(document.getElementById('root'));
    window.showTranscription = open => root.render(React.createElement(TranscriptionPanel, { open }));
    window.showTranscription(true);
  </script></body></html>` }))
  await page.goto(`${url}/study-fixture`)
  await page.getByLabel('选择转录媒体').waitFor({ state: 'attached' })
}

test('GUI uploads real recorded speech to production local ASR and restores server history', { timeout: 120000 }, async t => {
  const child=spawn(process.execPath,['scripts/qa/real-speech-stability.mjs','--server'],{stdio:['ignore','pipe','pipe'],env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}})
  t.after(async()=>{if(child.exitCode===null){const end=once(child,'exit');child.kill('SIGTERM');await end}})
  child.stderr.on('data',()=>{})
  const base=await new Promise((resolve,reject)=>{let buffer='';const timer=setTimeout(()=>reject(new Error('server timeout')),15000);child.stdout.on('data',data=>{buffer+=data;for(const line of buffer.split('\n')){try{const parsed=JSON.parse(line);if(parsed.port){clearTimeout(timer);resolve(`http://127.0.0.1:${parsed.port}`)}}catch{}}});child.on('error',reject)})
  const fixture=await browserFixture(t)
  const page=await fixture.browser.newPage({viewport:{width:1440,height:1050}})
  const errors=[]; page.on('pageerror',e=>errors.push(e.message))
  let lastJob, transcription
  await page.route('**/api/media/**',async route=>{
    const url=new URL(route.request().url())
    const response=await route.fetch({url:base+url.pathname+url.search,headers:{...route.request().headers(),'x-test-owner':'alice'}})
    if(url.pathname==='/api/media/jobs'&&route.request().method()==='POST')lastJob=(await response.json()).job.id
    if(lastJob&&url.pathname===`/api/media/jobs/${lastJob}`){const result=await response.json();if(result.job?.status==='completed')transcription=result.job.transcript}
    await route.fulfill({response})
  })
  await openStudio(page,fixture.url)
  await page.getByText('高级扩展（可选）',{exact:false}).click()
  await page.getByLabel('转录引擎').selectOption('mlx-whisper')
  await page.getByLabel('选择转录媒体').setInputFiles('/tmp/lingora-real-speech/english.wav')
  await page.getByRole('button',{name:'开始转录',exact:true}).click()
  await page.getByText(/And so my fellow Americans/i).first().waitFor({timeout:60000})
  assert.ok(transcription?.segments.length)
  await page.screenshot({path:'output/qa/2026-10-13/real-speech/gui-desktop.png',fullPage:true})
  await page.evaluate(()=>localStorage.clear())
  await page.reload()
  await page.getByText(/最近转录任务/).click()
  await page.getByRole('button',{name:/english.wav/}).first().click()
  await page.getByText(/And so my fellow Americans/i).first().waitFor()
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:'output/qa/2026-10-13/real-speech/gui-mobile.png',fullPage:true})
  assert.deepEqual(errors,[])
  await writeFile('output/qa/2026-10-13/real-speech/gui-report.json',JSON.stringify({jobId:lastJob,transcription,browserErrors:errors,realLocalInference:true,historyRestoredAfterBrowserDraftClear:true},null,2)+'\n')
})
