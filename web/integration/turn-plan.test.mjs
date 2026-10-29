import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture } from './browser-fixture.mjs'

function replyWith(socket, plan, spoken) {
  socket.onMessage(raw => {
    const message = JSON.parse(typeof raw === 'string' ? raw : raw.toString())
    if (message.type === 'session.hello') {
      socket.send(JSON.stringify({
        type: 'session.ready',
        event_id: 'evt_ready',
        request_event_id: message.event_id,
        protocol_version: '7.0.0',
        session_id: 'sess_plan',
        capabilities: [],
      }))
    }
    if (message.type === 'input.message') {
      socket.send(JSON.stringify({
        type: 'turn.plan',
        event_id: 'evt_plan',
        responseId: 'resp_plan',
        ...plan,
      }))
      socket.send(JSON.stringify({
        type: 'transcript.final',
        event_id: 'evt_transcript',
        role: 'assistant',
        responseId: 'resp_plan',
        content: spoken,
      }))
    }
  })
}

async function sendUtterance(page, url, text) {
  await page.goto(url)
  await page.getByRole('button', { name: '对话', exact: true }).click()
  await page.getByRole('textbox', { name: '对话输入', exact: true }).fill(text)
  await page.getByRole('button', { name: '发送', exact: true }).click()
  const plan = page.getByRole('group', { name: '这一轮的意图和指令' })
  await plan.waitFor()
  return plan
}

test('conversation: a multi-command reply shows the intent and command list', { timeout: 90000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.routeWebSocket('**/*', socket => replyWith(socket, {
    intents: [
      { id: 'open', name: 'device.open', summary: '打开天窗', status: 'unavailable' },
      { id: 'humidity', name: 'device.set', summary: '开启空气湿度', status: 'unavailable' },
      { id: 'song', name: 'media.play', summary: '播放那首歌', status: 'unavailable' },
    ],
    commands: [],
  }, '这几件事还没有对应能力。'))
  const plan = await sendUtterance(page, url, '打开天窗，把空气湿度打开，再放那首歌')
  const text = await plan.innerText()
  assert.match(text, /听懂了/)
  assert.match(text, /打开天窗/)
  assert.match(text, /开启空气湿度/)
  assert.match(text, /播放那首歌/)
  assert.match(text, /没有这项能力/)
  assert.equal(await plan.getByText('要做的').count(), 0)
  await page.getByText('这几件事还没有对应能力。').waitFor()
})

test('conversation: a declared command is listed under actions and a missing slot stays a question', { timeout: 90000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.routeWebSocket('**/*', socket => replyWith(socket, {
    intents: [
      { id: 'weather', name: 'weather.lookup', summary: '查北京天气', status: 'ready' },
      { id: 'humidity', name: 'device.set', summary: '湿度要调到多少', status: 'needs_slot' },
    ],
    commands: [
      { id: 'weather-command', intentId: 'weather', tool: 'weather' },
    ],
  }, '北京今天多云。湿度要调到多少？'))
  const plan = await sendUtterance(page, url, '北京天气怎么样，再把湿度调一下')
  const text = await plan.innerText()
  assert.match(text, /查北京天气/)
  assert.match(text, /将执行/)
  assert.match(text, /湿度要调到多少/)
  assert.match(text, /还缺信息/)
  assert.match(text, /要做的/)
  assert.match(text, /weather/)
  await page.getByText('北京今天多云。湿度要调到多少？').waitFor()
})
