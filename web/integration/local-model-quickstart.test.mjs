import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'

test('local model quickstart generates without opening advanced settings and retains install intent', { timeout: 60000 }, async t => {
  const fixture = await browserFixture(t)
  const page = await fixture.browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const models = [
    { id: 'qwen-test', name: '中文内置音色', family: 'qwen3_tts', variant: 'customvoice', state: 'installed', size: 1000000000 },
    { id: 'index-test', name: '参考声音克隆', family: 'index_tts2', state: 'not-installed', size: 2000000000, license: { spdx: 'Apache-2.0' } },
  ]
  let generated
  let installed
  await page.route('**/api/models', route => route.fulfill({ json: { models } }))
  await page.route('**/api/models/qwen-test/generate', route => {
    generated = route.request().postDataJSON()
    return route.fulfill({ contentType: 'audio/wav', body: Buffer.alloc(44) })
  })
  await page.route('**/api/models/index-test/install', route => {
    installed = route.request().postDataJSON()
    models[1].state = 'installed'
    return route.fulfill({ json: { ok: true } })
  })
  await page.route('**/quickstart-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    await import('/src/styles.css');
    const { default: Panel } = await import('/src/LocalModelPanel.jsx');
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Panel));
  </script></body></html>` }))
  await page.goto(`${fixture.url}/quickstart-fixture`)
  await page.getByRole('button', { name: '一键生成本地试听' }).waitFor()
  assert.equal(await page.getByLabel('下载源', { exact: true }).isVisible(), false)
  await page.getByRole('button', { name: '一键生成本地试听' }).click()
  await page.getByLabel('本地试听结果').waitFor()
  assert.equal(generated.text, '你好，这是本地语音试听。')
  assert.equal(generated.speaker, 'Vivian')
  await page.screenshot({ path: '/tmp/qwen-local-model-quickstart.png', fullPage: true })
  await page.getByRole('button', { name: '安装并准备试听' }).click()
  await page.getByLabel('我已了解并接受该模型的上游许可证').check()
  await page.getByRole('button', { name: '确认并继续' }).click()
  await page.getByRole('heading', { name: '参考声音克隆 · 试听与音色' }).waitFor()
  await page.getByText('模型已安装，填写下方必要信息即可试听。', { exact: true }).waitFor()
  assert.deepEqual(installed, { source: 'modelscope', acceptedLicense: true })
  assert.equal(await page.getByRole('button', { name: '生成试听', exact: true }).isDisabled(), true)
  assert.equal(await page.getByLabel('本地试听结果').count(), 0)
  assert.deepEqual(errors, [])
})
