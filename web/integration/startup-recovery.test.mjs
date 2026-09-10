import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'

test('startup recovery: failed application bundle keeps a visible retry screen', { timeout: 30000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  await page.route('**/src/main.jsx*', route => route.abort('failed'))
  await page.goto(url)
  await page.getByText('正在载入工作空间…', { exact: true }).waitFor()
  await page.getByRole('button', { name: '重新载入', exact: true }).waitFor({ timeout: 12000 })
  assert.equal(await page.locator('#startup-status').isVisible(), true)
  assert.notEqual(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)')
})

test('startup recovery: a render exception shows recovery instead of an empty root', { timeout: 30000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  await page.route('**/src/App.jsx*', route => route.fulfill({ contentType: 'application/javascript', body: 'export default function App(){throw new Error("isolated-render-failure")}' }))
  await page.goto(url)
  await page.getByRole('heading', { name: '页面暂时无法显示' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '重新载入', exact: true }).isVisible(), true)
  assert.equal(await page.locator('#startup-status').count(), 0)
  assert.equal((await page.locator('body').innerText()).includes('isolated-render-failure'), false)
})
