import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { browserFixture } from './browser-fixture.mjs'

test('Web avatar: opt-in, media readiness, interruption, narrow layouts and fallback', { timeout: 90_000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const received = []
  let send
  await page.route('**/src/realtime/avatar-room.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `export function connectAvatarRoom(options) {
      window.avatarTestOptions = options;
      window.avatarJoins = (window.avatarJoins || 0) + 1;
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 320;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#1b282c'; ctx.fillRect(0, 0, 640, 320);
      ctx.fillStyle = '#b9d4cb'; ctx.font = '24px sans-serif'; ctx.fillText('Avatar media fixture', 200, 164);
      const stream = canvas.captureStream(1); options.video.srcObject = stream;
      const timer = setTimeout(options.onReady, 10);
      return { startAudio: async () => {}, disconnect() { clearTimeout(timer); stream.getTracks().forEach(t => t.stop()); window.avatarLeaves = (window.avatarLeaves || 0) + 1; } };
    }`,
  }))
  await page.routeWebSocket('**/api/realtime**', socket => {
    send = event => socket.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }))
    socket.onMessage(raw => {
      const event = JSON.parse(raw)
      received.push(event)
      if (event.type === 'session.hello') {
        send({ type: 'session.ready', protocol_version: event.protocol.min, session_id: 'avatar-test', capabilities: event.capabilities, request_event_id: event.event_id })
        send({ type: 'voice.connection', state: 'connected' })
        send({ type: 'voice.ready', provider: 'dashscope', inputSampleRate: 16000 })
        send({ type: 'voice.ownership', state: 'active' })
        send({ type: 'avatar.state', state: 'off', available: true, sandbox: true })
      } else if (event.type === 'avatar.start') {
        send({ type: 'avatar.state', state: 'connecting', available: true })
        send({ type: 'avatar.state', state: 'ready', available: true, sessionId: 'avatar-room', room: { url: 'wss://fixture.invalid', token: 'test-subscriber' } })
      } else if (event.type === 'avatar.ready') {
        send({ type: 'playback.clear', reason: 'output_changed' })
        send({ type: 'avatar.state', state: 'active', available: true, sessionId: 'avatar-room', sandbox: true })
      } else if (event.type === 'avatar.stop') {
        send({ type: 'avatar.state', state: 'stopping', available: true })
        send({ type: 'avatar.state', state: event.reason === 'playback_unavailable' ? 'error' : 'off', reason: event.reason, available: true })
      } else if (event.type === 'interrupt') {
        send({ type: 'playback.clear', reason: 'user_interruption' })
        send({ type: 'voice.state', state: 'idle' })
      }
    })
  })
  await page.goto(url)
  await page.getByRole('button', { name: '对话', exact: true }).click()
  const toggle = page.getByRole('button', { name: '数字人', exact: true })
  await toggle.waitFor()
  await page.waitForFunction(() => !document.querySelector('.live-avatar-toggle')?.disabled)
  assert.equal(received.filter(event => event.type === 'avatar.start').length, 0)
  assert.ok(received.find(event => event.type === 'session.hello').capabilities.includes('avatar.output'))
  await toggle.click()
  await page.getByText('体验模式 · 单次约 1 分钟，不计额度').waitFor()
  assert.equal(received.filter(event => event.type === 'avatar.ready').length, 1)
  assert.equal(await page.locator('.live-avatar-stage video').count(), 1)
  const input = page.getByRole('textbox', { name: '对话输入', exact: true })
  await input.fill('数字人对话草稿')
  await mkdir('/tmp/liveavatar-browser', { recursive: true })
  for (const [width, height] of [[1280, 800], [375, 640], [320, 480]]) {
    await page.setViewportSize({ width, height })
    const bounds = await page.evaluate(() => {
      const composer = document.querySelector('.multimodal-composer').getBoundingClientRect()
      const video = document.querySelector('.live-avatar-stage').getBoundingClientRect()
      return { overflow: document.documentElement.scrollWidth > innerWidth, composerBottom: composer.bottom, videoBottom: video.bottom, composerTop: composer.top }
    })
    assert.equal(bounds.overflow, false)
    assert.ok(bounds.composerBottom <= height)
    assert.ok(bounds.videoBottom < bounds.composerTop)
    await page.screenshot({ path: `/tmp/liveavatar-browser/avatar-${width}.png` })
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  send({ type: 'voice.state', state: 'speaking' })
  await page.getByRole('button', { name: '停止播报', exact: true }).click()
  assert.equal(await page.locator('.live-avatar-stage audio').evaluate(element => element.muted), true)
  await page.getByRole('button', { name: '关闭数字人', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('.live-avatar-stage'))
  assert.ok(received.some(event => event.type === 'avatar.stop'))
  assert.equal(await input.inputValue(), '数字人对话草稿')
  await toggle.click()
  await page.getByText('体验模式 · 单次约 1 分钟，不计额度').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.waitForFunction(() => !document.querySelector('.live-avatar-stage'))
  assert.ok(received.some(event => event.type === 'avatar.stop' && event.reason === 'disabled'))
  await toggle.click()
  await page.getByText('体验模式 · 单次约 1 分钟，不计额度').waitFor()
  await page.evaluate(() => window.avatarTestOptions.onError())
  await page.getByText('数字人暂时不可用，已恢复语音模式。').waitFor()
  assert.equal(await page.locator('.live-avatar-stage').count(), 0)
  assert.ok(received.some(event => event.type === 'avatar.stop' && event.reason === 'playback_unavailable'))
  assert.deepEqual(errors, [])
})
