import test from 'node:test'
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { browserFixture, openStudio, openStudioView } from './browser-fixture.mjs'

test('AutoSubs UI checks prerequisites cancels and exports corrected timed subtitles', { timeout: 60000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  let installed = false, submitted = 0
  await page.route('**/api/media/transcription/providers', route => route.fulfill({ json: { providers: [{ id: 'autosubs', installed, message: installed ? '程序可用；模型缓存尚未核验。' : '未找到 AutoSubs CLI' }] } }))
  await page.route('**/api/media/transcription/readiness', route => route.fulfill({ json: { canSubmit: installed && route.request().postDataJSON().allowModelDownload, checks: [] } }))
  await page.route('**/api/media/assets', route => route.fulfill({ json: { source_ref: '/isolated.wav' } }))
  await page.route('**/api/media/jobs', route => {
    assert.deepEqual(route.request().postDataJSON().transcription_options, { provider: 'autosubs', model: 'small', diarize: false, allowModelDownload: true })
    submitted++
    return route.fulfill({ json: { job: submitted === 1 ? { id: 'demo', status: 'running' } : { id: 'done', status: 'completed', transcript: { segments: [{ id: 'one', text: '原始字幕', startMs: 0, endMs: 2000, speakerId: 'speaker_1' }] } } } })
  })
  await page.route('**/api/media/jobs/demo', route => route.fulfill({ json: { job: { id: 'demo', status: 'running' } } }))
  await page.route('**/api/media/jobs/demo/cancel', route => route.fulfill({ json: { job: { id: 'demo', status: 'cancelled' } } }))
  await openStudio(page, url)
  await openStudioView(page, '音频转录')
  await page.getByText('高级扩展（可选）', { exact: true }).click()
  await page.getByLabel('转录引擎', { exact: true }).selectOption('autosubs')
  await page.getByText('未找到 AutoSubs CLI', { exact: true }).waitFor()
  await page.getByLabel('选择转录媒体').setInputFiles({ name: 'demo.wav', mimeType: 'audio/wav', buffer: Buffer.from('fixture') })
  const start = page.getByRole('button', { name: '开始转录', exact: true })
  assert(await start.isDisabled())
  installed = true
  await page.getByRole('button', { name: '重新检查 AutoSubs' }).click()
  await page.getByText('程序可用；模型缓存尚未核验。', { exact: true }).waitFor()
  assert(await start.isDisabled())
  await page.getByRole('checkbox', { name: /允许 AutoSubs/ }).check()
  await start.click()
  await page.getByRole('button', { name: '取消转录' }).click()
  await page.getByText('转录任务已取消，可以重新提交。').waitFor()
  await start.click()
  await page.getByText('校对字幕（1 条）').click()
  await page.getByLabel('字幕 1 文字').fill('校对后的中文')
  await page.getByLabel('字幕 1 说话人').fill('旁白')
  await page.getByLabel('字幕 1 结束秒').fill('-1')
  await page.getByRole('alert').filter({ hasText: '时间无效' }).waitFor()
  assert(await page.getByRole('button', { name: '下载 VTT 字幕' }).isDisabled())
  await page.getByLabel('字幕 1 结束秒').fill('1.25')
  for (const [label, expected] of [['下载 VTT 字幕', /00:00:01.250\n校对后的中文/], ['下载 JSON 字幕', /"speakerId": "旁白"/]]) {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: label }).click()
    assert.match(await text(await (await download).createReadStream()), expected)
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
})
