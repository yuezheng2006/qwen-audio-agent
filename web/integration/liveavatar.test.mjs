import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'

test('Web avatar: conversation chrome hides incomplete LiveAvatar', { timeout: 90_000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const received = []
  await page.routeWebSocket('**/api/realtime**', socket => {
    const send = event => socket.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }))
    socket.onMessage(raw => {
      const event = JSON.parse(raw)
      received.push(event)
      if (event.type === 'session.hello') {
        send({ type: 'session.ready', protocol_version: event.protocol.min, session_id: 'avatar-test', capabilities: event.capabilities, request_event_id: event.event_id })
        send({ type: 'voice.connection', state: 'connected' })
        send({ type: 'voice.ready', provider: 'dashscope', inputSampleRate: 16000 })
        send({ type: 'voice.ownership', state: 'active' })
        send({ type: 'avatar.state', state: 'off', available: true, sandbox: true })
      }
    })
  })
  await page.goto(url)
  await page.getByRole('button', { name: '对话', exact: true }).click()
  await page.getByRole('textbox', { name: '对话输入', exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelector('.conversation-audio'))
  assert.equal(await page.getByRole('button', { name: '数字人', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: '关闭数字人', exact: true }).count(), 0)
  assert.equal(await page.locator('.live-avatar-toggle').count(), 0)
  assert.equal(await page.locator('.live-avatar-stage').count(), 0)
  assert.equal(await page.getByText('体验模式 · 单次约 1 分钟，不计额度').count(), 0)
  assert.equal(received.filter(event => event.type === 'avatar.start').length, 0)
  assert.ok(received.find(event => event.type === 'session.hello')?.capabilities.includes('avatar.output'))
  assert.deepEqual(errors, [])
})
