import test from 'node:test'
import assert from 'node:assert/strict'
import { browserFixture, openStudio, openStudioView, revealStudioHistory } from './browser-fixture.mjs'

async function openClone(t) {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  await page.route('**/api/voice/capabilities', route => route.fulfill({ json: { providers: [{ id: 'dashscope', can_enroll: true, can_import_id: true }] } }))
  await openStudio(page, url)
  await openStudioView(page, '声音克隆')
  return page
}

test('clone service and model controls share one aligned row', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  const row = await page.evaluate(() => {
    const service = document.querySelector('.clone-shared-settings .ui-select-trigger')
    const model = document.querySelector('.clone-shared-settings [aria-label="模型 ID"]')
    const settings = document.querySelector('.clone-shared-settings')
    const serviceBox = service.getBoundingClientRect()
    const modelBox = model.getBoundingClientRect()
    return {
      topDiff: Math.abs(serviceBox.top - modelBox.top),
      heightDiff: Math.abs(serviceBox.height - modelBox.height),
      serviceHeight: serviceBox.height,
      overflow: settings.scrollWidth > settings.clientWidth + 1,
    }
  })
  assert.ok(row.topDiff < 1, JSON.stringify(row))
  assert.ok(row.heightDiff < 1, JSON.stringify(row))
  assert.equal(row.serviceHeight, 36)
  assert.equal(row.overflow, false)
})

test('clone workbench packs sample and extract without a sparse gap', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  const layout = await page.evaluate(() => {
    const settings = document.querySelector('.clone-shared-settings')
    const workbench = document.querySelector('.clone-workbench')
    const recorder = document.querySelector('.voice-recorder')
    const extract = document.querySelector('.voice-recorded-clone-form')
    const importForm = document.querySelector('.voice-import-form')
    const s = settings.getBoundingClientRect()
    const w = workbench.getBoundingClientRect()
    const r = recorder.getBoundingClientRect()
    const e = extract.getBoundingClientRect()
    const i = importForm.getBoundingClientRect()
    return {
      settingsToWorkbench: w.top - s.bottom,
      recorderExtractTop: Math.abs(r.top - e.top),
      importBelowWorkbench: i.top - w.bottom,
      sameSurface: recorder.parentElement === extract.parentElement,
    }
  })
  assert.equal(layout.sameSurface, true)
  assert.ok(layout.settingsToWorkbench < 32, JSON.stringify(layout))
  assert.ok(layout.recorderExtractTop < 2, JSON.stringify(layout))
  assert.ok(layout.importBelowWorkbench < 32, JSON.stringify(layout))
})

test('clone recorder stops a late microphone grant after leaving the tab', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  await page.evaluate(() => {
    window.stoppedDemoTracks = 0
    window.startedDemoRecorders = 0
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: () => new Promise(resolve => { window.resolveDemoMicrophone = () => resolve({ getTracks: () => [{ stop: () => { window.stoppedDemoTracks++ } }] }) }) })
    window.MediaRecorder = class { static isTypeSupported() { return true } constructor() { window.startedDemoRecorders++ } }
  })
  await page.getByRole('button', { name: '开始录音', exact: true }).click()
  await page.waitForFunction(() => typeof window.resolveDemoMicrophone === 'function')
  await openStudioView(page, '合成')
  await page.evaluate(() => window.resolveDemoMicrophone())
  await page.waitForFunction(() => window.stoppedDemoTracks === 1)
  assert.equal(await page.evaluate(() => window.startedDemoRecorders), 0)
  await openStudioView(page, '声音克隆')
  assert.equal(await page.getByRole('button', { name: '开始录音', exact: true }).isEnabled(), true)
})

test('clone upload rejects empty audio before it becomes an applicable sample', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  await page.locator('.voice-upload-dropzone input').setInputFiles({ name: 'empty.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) })
  await page.getByRole('alert').filter({ hasText: '非空' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '开始提取音色', exact: true }).isDisabled(), true)
  assert.equal(await page.locator('.voice-recorded-audio').count(), 0)
})

test('design can preview an existing approved voice and retry a failed preview', { timeout: 60000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  const profile = { id: 'saved-design', label: '已保存旁白', source: 'design', provider: 'dashscope', status: 'ready', remote_voice_id: 'fixture-design' }
  await page.route('**/api/voice/capabilities', route => route.fulfill({ json: { providers: [{ id: 'dashscope', can_design: true, design_configured: true }] } }))
  await page.route('**/api/voice/profiles', route => route.fulfill({ json: { profiles: [profile] } }))
  let requests = 0
  await page.route('**/api/voice/preview', route => {
    requests++
    assert.equal(route.request().postDataJSON().profile_id, profile.id)
    return requests === 1 ? route.fulfill({ status: 503, json: { error: '演示临时不可用' } }) : route.fulfill({ contentType: 'audio/wav', body: Buffer.from('RIFFfixture') })
  })
  await openStudio(page, url)
  await openStudioView(page, '声音设计')
  await page.getByRole('listitem').filter({ hasText: '已保存旁白' }).click()
  await page.getByRole('button', { name: '试听已保存音色' }).click()
  await page.getByRole('alert').filter({ hasText: '演示临时不可用' }).waitFor()
  await page.getByRole('button', { name: '试听已保存音色' }).click()
  await page.locator('.design-preview-player').waitFor()
  assert.match(await page.locator('.voice-design-panel audio').getAttribute('src'), /voice\/profiles\/saved-design\/preview$/)
  assert.equal(requests, 2)
})

test('native clone sample decodes locally and stops Web Audio when leaving clone', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  await page.evaluate(() => {
    window.__TAURI_INTERNALS__ = {}
    window.sampleStarts = 0; window.sampleStops = 0; window.sampleCloses = 0
    window.OfflineAudioContext = class { async decodeAudioData() { return { duration: 12 } } }
    window.AudioContext = class {
      async resume() {}
      async decodeAudioData() { return { duration: 12 } }
      createBufferSource() { return { connect() {}, start() { window.sampleStarts++ }, stop() { window.sampleStops++ } } }
      async close() { window.sampleCloses++ }
    }
  })
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  await page.locator('.voice-upload-dropzone input').setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('isolated sample decoder fixture') })
  await page.getByRole('button', { name: '试听当前样本' }).click()
  await page.waitForFunction(() => window.sampleStarts === 1)
  await openStudioView(page, '合成')
  await page.waitForFunction(() => window.sampleStops === 1 && window.sampleCloses === 1)
  assert.equal(await page.locator('.voice-recorded-audio').count(), 0)
})

test('native preview decodes a real PCM WAV with browser Web Audio', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  await page.evaluate(() => {
    window.__TAURI_INTERNALS__ = {}
    window.realSampleDecodes = 0
    const Context = window.AudioContext || window.webkitAudioContext
    window.AudioContext = class extends Context {
      async decodeAudioData(data) {
        const result = await super.decodeAudioData(data)
        if (result.length > 0 && result.duration > 0) window.realSampleDecodes++
        return result
      }
    }
  })
  const wav = Buffer.alloc(44 + 32000)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(32000, 40)
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  await page.locator('.voice-upload-dropzone input').setInputFiles({ name: 'real-pcm.wav', mimeType: 'audio/wav', buffer: wav })
  await page.getByRole('button', { name: '试听当前样本' }).click()
  await page.waitForFunction(() => window.realSampleDecodes === 1)
  await openStudioView(page, '合成')
})

test('native workbench switches real decoded results through one playback channel', { timeout: 60000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  const wav = Buffer.alloc(44 + 320000)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(320000, 40)
  await page.route('**/api/voice/profiles', route => route.fulfill({ json: { profiles: [{ id: 'fixture', label: '测试旁白', provider: 'dashscope', source: 'design', status: 'ready', remote_voice_id: 'fixture' }] } }))
  await page.route('**/api/voice/narrate', route => route.fulfill({ json: { audio_base64: wav.toString('base64') } }))
  await openStudio(page, url)
  await page.locator('.studio-voice-option').first().click()
  await page.getByRole('textbox', { name: '文稿', exact: true }).fill('真实解码的隔离测试文稿。')
  await page.evaluate(() => {
    window.__TAURI_INTERNALS__ = {}
    window.resultStarts = 0; window.resultStops = 0
    const Context = window.AudioContext || window.webkitAudioContext
    window.AudioContext = class extends Context {
      createBufferSource() {
        const source = super.createBufferSource()
        const start = source.start.bind(source); const stop = source.stop.bind(source)
        source.start = (...args) => { window.resultStarts++; return start(...args) }
        source.stop = (...args) => { window.resultStops++; return stop(...args) }
        return source
      }
    }
  })
  await page.getByRole('button', { name: '生成音频', exact: true }).click()
  await revealStudioHistory(page)
  await page.getByRole('button', { name: '生成音频', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.studio-history-item').length === 2)
  await page.locator('.studio-history-item').nth(0).getByRole('button', { name: '播放生成结果' }).click()
  await page.waitForFunction(() => window.resultStarts === 1)
  await page.locator('.studio-history-item').nth(1).getByRole('button', { name: '播放生成结果' }).click()
  await page.waitForFunction(() => window.resultStarts === 2 && window.resultStops === 1)
  await openStudioView(page, '声音库')
  await page.waitForFunction(() => window.resultStops === 2)
})
