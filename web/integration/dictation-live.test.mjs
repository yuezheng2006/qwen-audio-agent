// Explicit opt-in: exercises real local ASR with a synthetic speech fixture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserFixture } from './browser-fixture.mjs'

test('real local Omni dictation through the GUI', { skip: process.env.LINGORA_LIVE_OMNI !== '1', timeout: 180000 }, async t => {
  const fixture = await browserFixture(t)
  const page = await fixture.browser.newPage({ viewport: { width: 1200, height: 900 } })
  const evidence = fileURLToPath(new URL('../../output/qa/2026-10-12/omni-migration/', import.meta.url))
  await mkdir(evidence, { recursive: true })
  let result
  await page.route('**/api/dictation/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    assert.ok(['/api/dictation/status', '/api/dictation/transcribe'].includes(url.pathname))
    const response = await fetch(`http://127.0.0.1:3101${url.pathname}`, { method: request.method(), headers: request.method() === 'POST' ? { 'content-type': request.headers()['content-type'] } : {}, body: request.postDataBuffer() || undefined, signal: AbortSignal.timeout(150000) })
    const body = await response.text()
    if (url.pathname.endsWith('/transcribe')) result = JSON.parse(body)
    await route.fulfill({ status: response.status, contentType: 'application/json', body })
  })
  await page.route('**/dictation-live', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root { height:auto !important; overflow:visible !important; }</style></head><body style="font-family:system-ui;margin:24px"><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type; window.__vite_plugin_react_preamble_installed__=true;
    await import('/src/styles.css'); await import('/src/ui-controls.css');
    import React from '/node_modules/.vite/deps/react.js'; import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    const {default:Panel}=await import('/src/TranscriptionPanel.jsx'); ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Panel,{open:true}));
    </script></body></html>` }))
  await page.goto(`${fixture.url}/dictation-live`)
  await page.getByRole('button', { name: '专业语音输入', exact: true }).click()
  await page.getByText('SGLang Omni · 原生 MLX 已就绪').waitFor()
  await page.getByLabel('导入专业语音录音').setInputFiles({ name: 'engineering.wav', mimeType: 'audio/wav', buffer: await readFile(new URL('../../output/qa/2026-10-12/dictation/engineering-synthetic.wav', import.meta.url)) })
  const output = page.getByLabel('专业语音输入结果')
  await output.waitFor({ timeout: 150000 })
  const text = await output.inputValue()
  assert.equal(result.asrProvider, 'omni')
  for (const word of ['MLX', 'Qwen', 'Ollama', '不要删除原始录音']) assert.ok(text.includes(word), word)
  await page.screenshot({ path: `${evidence}/gui-real-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  const heading = await page.locator('.dictation-heading').boundingBox()
  const grid = await page.locator('.dictation-grid').boundingBox()
  assert.ok(grid.y >= heading.y + heading.height, 'heading must not overlap controls on narrow screens')
  await page.screenshot({ path: `${evidence}/gui-real-mobile.png`, fullPage: true })
  await writeFile(`${evidence}/gui-real-result.json`, JSON.stringify(result, null, 2))
})
