import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserFixture } from './browser-fixture.mjs'

test('professional dictation uploads, keeps originals, restores, retries and fits mobile', { timeout: 90000 }, async t => {
  const fixture = await browserFixture(t)
  const page = await fixture.browser.newPage({ viewport: { width: 1200, height: 900 } })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  let fail = false
  let body = ''
  let requests = 0
  let delayed = false, delayedRoute
  await page.route('**/api/dictation/status', route => route.fulfill({ json: { ready: true, model: 'omni-qwen3-asr-0.6b-4bit', engine: 'SGLang Omni · 原生 MLX', polishReady: false } }))
  await page.route('**/api/dictation/transcribe', route => {
    requests++
    body = route.request().postDataBuffer().toString()
    if (delayed) { delayedRoute = route; return }
    return route.fulfill(fail ? { status: 503, json: { error: '识别程序暂不可用' } } : { json: { raw: '用 m l x 运行 Qwen', text: '用 MLX 运行 Qwen', changes: [{ from: 'm l x', to: 'MLX' }], mode: 'terms', totalMs: 1800 } })
  })
  await page.route('**/dictation-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root { height:auto !important; overflow:visible !important; }</style></head><body style="font-family:system-ui;margin:24px"><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type; window.__vite_plugin_react_preamble_installed__=true;
    await import('/src/styles.css'); await import('/src/ui-controls.css');
    import React from '/node_modules/.vite/deps/react.js'; import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    const {default:Panel}=await import('/src/TranscriptionPanel.jsx'); const root=ReactDOM.createRoot(document.getElementById('root')); window.showPanel=open=>root.render(React.createElement(Panel,{open})); window.showPanel(true);
    </script></body></html>` }))
  await page.goto(`${fixture.url}/dictation-fixture`)
  await page.getByRole('button', { name: '专业语音输入', exact: true }).click()
  await page.getByText('SGLang Omni · 原生 MLX 已就绪').waitFor()
  await page.getByLabel('导入专业语音录音').setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('audio-fixture') })
  await page.getByLabel('专业语音输入结果').waitFor()
  assert.equal(await page.getByLabel('专业语音输入结果').inputValue(), '用 MLX 运行 Qwen')
  assert.ok(body.includes('name="glossary"'))
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copiedDictation = text } } }))
  await page.getByLabel('专业语音输入结果').fill('修订后的 MLX 输入')
  await page.getByRole('button', { name: '复制文字', exact: true }).click()
  assert.equal(await page.evaluate(() => window.copiedDictation), '修订后的 MLX 输入')
  await page.getByText('查看原始转写与术语变化').click()
  await page.getByRole('button', { name: '恢复原始转写' }).click()
  assert.equal(await page.getByLabel('专业语音输入结果').inputValue(), '用 m l x 运行 Qwen')
  fail = true
  await page.getByRole('button', { name: '用当前设置重新处理' }).click()
  await page.getByText('识别程序暂不可用', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('专业语音输入结果').inputValue(), '用 m l x 运行 Qwen')
  await page.getByText('专业词典与表达偏好').click()
  await page.getByLabel('专业词典', { exact: true }).fill('MLX = m l x')
  await page.getByRole('button', { name: '保存偏好' }).click()
  await page.getByText('术语和表达偏好已保存在此浏览器').waitFor()
  const evidence = fileURLToPath(new URL('../../output/qa/2026-10-12/omni-migration/', import.meta.url))
  await mkdir(evidence, { recursive: true })
  await page.screenshot({ path: `${evidence}/mock-desktop.png`, fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  const heading = await page.locator('.dictation-heading').boundingBox()
  const grid = await page.locator('.dictation-grid').boundingBox()
  assert.ok(grid.y >= heading.y + heading.height, 'heading does not overlap controls')
  await page.screenshot({ path: `${evidence}/mock-mobile.png`, fullPage: true })
  fail = false
  delayed = true
  await page.getByRole('button', { name: '用当前设置重新处理' }).click()
  await page.getByText(/按 Esc 可取消/).waitFor()
  await page.keyboard.press('Escape')
  await page.getByText('已取消，原有结果仍保留').waitFor()
  assert.equal(await page.getByLabel('专业语音输入结果').inputValue(), '用 m l x 运行 Qwen')
  if (delayedRoute) await delayedRoute.fulfill({ json: { text: '不应覆盖原有结果', raw: '', changes: [], totalMs: 1 } }).catch(() => {})
  delayed = false
  await page.evaluate(() => {
    window.stoppedTracks = 0;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => ({ getTracks: () => [{ stop: () => window.stoppedTracks++ }] }) });
    window.MediaRecorder = class {
      static isTypeSupported() { return true }
      constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; (window.testRecorders ||= []).push(this) }
      start() { this.state = 'recording' }
      stop() { this.state = 'inactive'; queueMicrotask(() => { this.ondataavailable?.({ data: new Blob(['recorded']) }); this.onstop?.() }) }
    };
  })
  await page.getByRole('button', { name: '开始录音', exact: true }).click()
  await page.getByRole('button', { name: /结束并识别/ }).waitFor({ timeout: 5000 }).catch(async error => { throw new Error(`${error.message}\n${await page.locator('body').innerText()}`) })
  await page.getByRole('button', { name: /结束并识别/ }).click()
  await page.getByLabel('专业语音输入结果').waitFor()
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="专业语音输入结果"]').value === '用 MLX 运行 Qwen')
  assert.ok(await page.evaluate(() => window.stoppedTracks >= 1))
  await page.getByRole('button', { name: '开始录音', exact: true }).click()
  await page.getByRole('button', { name: /结束并识别/ }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByText('已取消，原有结果仍保留').waitFor()
  await page.getByRole('button', { name: '开始录音', exact: true }).click()
  await page.getByRole('button', { name: /结束并识别/ }).waitFor()
  await page.evaluate(() => window.testRecorders.at(-2).onerror())
  assert.equal(await page.getByRole('button', { name: /结束并识别/ }).isVisible(), true, 'late recorder error must not cancel new recording')
  const beforeClose = requests
  await page.evaluate(() => window.showPanel(false))
  await page.waitForFunction(() => window.stoppedTracks >= 2)
  assert.equal(requests, beforeClose)
  assert.deepEqual(errors, [])
})
