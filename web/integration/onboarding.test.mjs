import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'
const evidence = new URL('../../output/qa/2026-10-14/onboarding/', import.meta.url)

async function setup(t, { failure = false } = {}) {
  const fixture = await browserFixture(t, { firstRun: true })
  const page = await fixture.browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(12000)
  await page.addInitScript(({ failure }) => {
    localStorage.setItem('lingora.theme', 'light')
    window.nativeCalls = []
    window.failEnvironment = failure
    window.microphoneRequests = 0
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.microphoneRequests++; throw new Error('Microphone must remain untouched') }
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      window.nativeCalls.push(command)
      if (command === 'client_info') return { client: 'tauri', platform: 'darwin', architecture: 'aarch64', version: '0.1.0' }
      if (command === 'environment_status') {
        if (window.failEnvironment) throw new Error('测试：环境检查失败')
        return { platform: 'darwin', runtimeReady: true, localSpeech: true, ffmpeg: true, ffprobe: true, services: {}, device: { osVersion: '26.0', architecture: 'arm64', chip: 'Apple M5 Pro', memoryBytes: 24 * 1024 ** 3, availableDiskBytes: 64 * 1024 ** 3 } }
      }
      if (command === 'gateway_health') return { reachable: false }
      if (command === 'gateway_start') return { ok: true }
      throw new Error(`Unexpected native command ${command}`)
    } }
  }, { failure })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(fixture.url)
  await mkdir(evidence, { recursive: true })
  await page.getByRole('dialog').waitFor().catch(async error => { await page.screenshot({ path: new URL('startup-failure.png', evidence).pathname }); error.message += '\nPage errors: ' + errors.join('; ') + '\n' + (await page.locator('body').innerText()).slice(0, 1200); throw error })
  return { page, fixture, errors }
}

test('native welcome shows truthful checks, skip persists, settings can reopen', { timeout: 90000 }, async t => {
  const { page, errors } = await setup(t)
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Apple M5 Pro', { exact: false }).waitFor()
  await page.screenshot({ path: new URL('device-desktop.png', evidence).pathname })
  for (let n = 0; n < 16; n++) {
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))), true)
  }
  await dialog.getByRole('button', { name: '稍后设置', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lingora.onboarding.v1')).status), 'skipped')
  await page.reload()
  await page.locator('.app-rail').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.locator('.app-rail').getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '检查', exact: true }).click()
  await page.getByRole('button', { name: '重新打开使用引导' }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => window.microphoneRequests), 0)
  assert.deepEqual(errors, [])
})

test('all four steps work on a narrow screen and dictation opens without recording', { timeout: 90000 }, async t => {
  const { page, errors } = await setup(t)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const dialog = page.getByRole('dialog')
  for (let step = 0; step < 4; step++) {
    await page.screenshot({ path: new URL(`step-${step + 1}-mobile.png`, evidence).pathname })
    assert.equal(await dialog.evaluate(el => el.scrollWidth > el.clientWidth + 1), false)
    assert.equal(await dialog.evaluate(el => { const head = el.querySelector('.onboarding-header').getBoundingClientRect(); const tabs = el.querySelector('.onboarding-steps').getBoundingClientRect(); const body = el.querySelector('.onboarding-body').getBoundingClientRect(); return tabs.bottom <= head.bottom && body.top >= head.bottom - 1 }), true, 'header, tabs and content must not overlap')
    const next = dialog.getByRole('button', { name: step === 3 ? '开始使用' : '继续', exact: true })
    await next.scrollIntoViewIfNeeded()
    if (step < 3) await next.click()
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await page.evaluate(() => { delete document.documentElement.dataset.theme })
  assert.equal(await dialog.evaluate(el => el.scrollWidth > el.clientWidth + 1), false)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await dialog.count(), 1)
  assert.equal(await dialog.evaluate(el => { const bounds = el.getBoundingClientRect(); const footer = el.querySelector('.onboarding-footer').getBoundingClientRect(); return footer.top >= bounds.top && footer.bottom <= bounds.bottom + 1 }), true, 'footer must remain inside the dialog')
  const primaryAction = dialog.locator('.onboarding-footer .ui-button--primary')
  await primaryAction.hover()
  const primaryContrast = await primaryAction.evaluate(el => {
    const style = getComputedStyle(el)
    const luminance = rgb => {
      const channels = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => {
        const value = channel / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      })
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
    }
    const foreground = luminance(style.color)
    const background = luminance(style.backgroundColor)
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
  })
  assert.ok(primaryContrast >= 4.5, `Hovered primary button contrast must meet 4.5:1, got ${primaryContrast}`)
  await page.screenshot({ path: new URL('dictation-dark-320.png', evidence).pathname })
  await dialog.getByRole('button', { name: /去试试听写/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('region', { name: '本地专业语音输入' }).waitFor()
  assert.equal(await page.evaluate(() => window.microphoneRequests), 0)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lingora.onboarding.v1')).status), 'completed')
  assert.deepEqual(errors, [])
})

test('environment failure stays recoverable and does not invent passing hardware checks', { timeout: 90000 }, async t => {
  const { page, errors } = await setup(t, { failure: true })
  const dialog = page.getByRole('dialog')
  await dialog.getByText(/测试：环境检查失败/).waitFor()
  assert.equal(await dialog.getByText('Apple M5 Pro', { exact: false }).count(), 0)
  await page.screenshot({ path: new URL('device-error.png', evidence).pathname })
  await page.evaluate(() => { window.failEnvironment = false })
  await dialog.getByRole('button', { name: /重新检查/ }).click()
  await dialog.getByText('Apple M5 Pro', { exact: false }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => window.microphoneRequests), 0)
  assert.deepEqual(errors, [])
})


test('model management opens from the guide without auto-installing a model', { timeout: 90000 }, async t => {
  const { page, errors } = await setup(t)
  const writes = []
  page.on('request', request => { if (request.url().includes('/api/models') && request.method() !== 'GET') writes.push(request.url()) })
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: /2.*模型/ }).click()
  await dialog.getByRole('button', { name: /打开模型管理/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.locator('#studio-panel-catalogue').waitFor({ state: 'visible' })
  assert.deepEqual(writes, [])
  assert.equal(await page.evaluate(() => window.microphoneRequests), 0)
  assert.deepEqual(errors, [])
})
