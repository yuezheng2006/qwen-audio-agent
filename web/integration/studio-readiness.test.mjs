import { LocalAudioCppRuntime } from '../../server/src/voice/local-runtime/service.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'
import { studioProfileReadiness } from '../../server/src/app/studio-readiness.mjs'

test('capability panel displays provider-specific checks and refreshes repaired local models', { timeout: 60000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 960, height: 900 } })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  let installed = false
  let version = 'v0.7.4'
  const runtime = new LocalAudioCppRuntime({
    manager: { resolveInstalled: async () => {
      if (!installed) throw Object.assign(new Error('missing'), { code: 'model_not_installed' })
      return { engineMinimum: 'v0.9.1' }
    } },
    supervisor: {}, runtimePath() { assert.fail('readiness must not install') }, outputDirectory: '/unused',
    inspectRuntime: async () => ({ status: 'configured', version }),
  })
  await page.route('**/api/studio/readiness', async route => {
    const item = await studioProfileReadiness({
      config: { cascade: { localModelRuntime: { synthesize() { assert.fail('no inference in readiness') } } } },
      profiles: [
        { id: 'local', label: '我的本地音色', provider: 'local-audiocpp', target_model: 'fixture', status: 'ready' },
        { id: 'cloud', label: '云端音色', provider: 'dashscope', remote_voice_id: 'fixture', status: 'ready' },
      ],
      checkLocalModel: id => runtime.readiness(id),
    })
    await route.fulfill({ json: { items: [item] } })
  })
  await page.route('**/readiness-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type; window.__vite_plugin_react_preamble_installed__ = true;
    const { default: Panel } = await import('/src/CapabilityCheckPanel.jsx');
    import '/src/styles.css'; import '/src/settings-shell.css';
    import React from '/node_modules/.vite/deps/react.js'; import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Panel, { active: true }));
  </script></body></html>` }))
  await page.goto(`${url}/readiness-fixture`)
  await page.getByText(/关联的本地模型未安装/).waitFor()
  installed = true
  await page.getByRole('button', { name: '重新检查' }).click()
  await page.getByText(/低于模型要求的 v0.9.1/).waitFor()
  version = 'v0.9.1'
  await page.getByRole('button', { name: '重新检查' }).click()
  await page.getByText(/满足最低版本 v0.9.1/).waitFor()
  assert.equal(await page.getByText('请先配置通义语音密钥', { exact: false }).count(), 1)
  assert.equal(await page.getByText('我的本地音色', { exact: true }).count(), 1)
  if (process.env.READINESS_SCREENSHOT) {
    await page.screenshot({ path: process.env.READINESS_SCREENSHOT, fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  assert.deepEqual(errors, [])
})
