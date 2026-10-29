import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { browserFixture, openStudio, openStudioView, revealStudioHistory } from './browser-fixture.mjs'

async function openClone(t) {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  await page.route('**/api/environment/services', route => route.fulfill({ json: { services: { DASHSCOPE_API_KEY: true } } }))
  await page.route('**/api/voice/capabilities', route => route.fulfill({ json: { providers: [{ id: 'dashscope', can_enroll: true, can_import_id: true }] } }))
  await openStudio(page, url)
  await openStudioView(page, '声音克隆')
  return page
}

test('clone service and model controls share one aligned row', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  const collapsed = await page.evaluate(() => {
    const model = document.querySelector('.clone-model-field .ui-select-trigger')
    return Math.round(model?.getBoundingClientRect().height || 0)
  })
  assert.equal(collapsed, 0)
  await page.getByRole('button', { name: '选项', exact: true }).click()
  await page.getByRole('radio', { name: '通义语音', exact: true }).waitFor()
  const trigger = page.locator('.clone-model-field .ui-select-trigger')
  await trigger.waitFor()
  const row = await page.evaluate(() => {
    const service = document.querySelector('.clone-provider-toggle .ui-toggle-item[data-state="on"]')
    const model = document.querySelector('.clone-model-field .ui-select-trigger')
    const settings = document.querySelector('.clone-shared-settings')
    const serviceBox = service.getBoundingClientRect()
    const modelBox = model.getBoundingClientRect()
    return {
      topDiff: Math.abs(serviceBox.top - modelBox.top),
      heightDiff: Math.abs(serviceBox.height - modelBox.height),
      serviceHeight: serviceBox.height,
      modelHeight: modelBox.height,
      modelWidth: Math.round(modelBox.width),
      settingsWidth: Math.round(settings.clientWidth),
      overflow: settings.scrollWidth > settings.clientWidth + 1,
      toggle: Boolean(document.querySelector('.clone-model-toggle')),
      input: Boolean(document.querySelector('.clone-shared-settings input')),
      value: model.querySelector('.ui-select-value')?.textContent.trim(),
    }
  })
  assert.ok(row.topDiff < 1, JSON.stringify(row))
  assert.ok(row.heightDiff < 1, JSON.stringify(row))
  assert.equal(row.serviceHeight, 36)
  assert.equal(row.modelHeight, 36)
  assert.equal(row.overflow, false)
  assert.equal(row.toggle, false)
  assert.equal(row.input, false)
  assert.equal(row.value, 'Flash')
  assert.ok(row.modelWidth < row.settingsWidth / 2, JSON.stringify(row))
  await trigger.click()
  await page.getByRole('menuitem', { name: 'Plus', exact: true }).click()
  await trigger.filter({ hasText: 'Plus' }).waitFor()
})

test('clone workbench packs sample and extract without a sparse gap', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  await page.getByRole('tab', { name: '录音', exact: true }).waitFor()
  await page.getByRole('tab', { name: '上传音频', exact: true }).waitFor()
  await page.getByText('录制你自己的声音', { exact: true }).waitFor()
  const layout = await page.evaluate(() => {
    const heading = document.querySelector('.clone-heading')
    const workbench = document.querySelector('.clone-workbench')
    const recorder = document.querySelector('.voice-recorder')
    const extract = document.querySelector('.voice-recorded-clone-form')
    const importForm = document.querySelector('.voice-import-form')
    const tips = document.querySelector('.clone-capture-tips')
    const record = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === '开始录音')
    const h = heading.getBoundingClientRect()
    const w = workbench.getBoundingClientRect()
    const r = recorder.getBoundingClientRect()
    const e = extract.getBoundingClientRect()
    const i = importForm.getBoundingClientRect()
    return {
      headingToWorkbench: w.top - h.bottom,
      recorderExtractGap: e.top - r.bottom,
      importBelowWorkbench: i.top - w.bottom,
      tipsHeight: tips.getBoundingClientRect().height,
      recordHeight: Math.round(record.getBoundingClientRect().height),
      sameSurface: recorder.parentElement === extract.parentElement,
      pageOverflow: document.documentElement.scrollHeight - window.innerHeight,
      glow: Boolean(document.querySelector('.clone-capture .voice-glow')),
      idleOrb: Boolean(document.querySelector('.clone-capture .clone-call-orb')),
    }
  })
  assert.equal(layout.sameSurface, true)
  assert.ok(layout.headingToWorkbench < 32, JSON.stringify(layout))
  assert.ok(layout.recorderExtractGap < 8, JSON.stringify(layout))
  assert.ok(layout.importBelowWorkbench < 32, JSON.stringify(layout))
  assert.ok(layout.tipsHeight > 80, JSON.stringify(layout))
  assert.equal(layout.recordHeight, 44)
  assert.ok(layout.pageOverflow < 8, JSON.stringify(layout))
  assert.equal(layout.glow, false)
  assert.equal(layout.idleOrb, false)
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
    window.OfflineAudioContext = class { async decodeAudioData() { return { duration: 12, sampleRate: 16000, length: 192000, numberOfChannels: 1, getChannelData: () => Float32Array.from({ length: 192000 }, (_, i) => .15 * Math.sin(i * .1)) } } }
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

async function captureCloneEvidence(page, name) {
  const directory = process.env.LINGORA_BROWSER_ARTIFACTS
  if (!directory) return
  await mkdir(directory, { recursive: true })
  await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true })
}

function cloneFixtureWav(seconds = 4) {
  const size = seconds * 16000 * 2
  const wav = Buffer.alloc(44 + size)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(size, 40)
  for (let index = 0; index < seconds * 16000; index++) wav.writeInt16LE(Math.round(5000 * Math.sin(index * 2 * Math.PI * 220 / 16000)), 44 + index * 2)
  return wav
}

test('clone reports unavailable sample transport beside the primary action without submitting', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  let submissions = 0
  await page.route('**/api/voice/clone', route => { submissions++; return route.fulfill({ json: {} }) })
  await page.route('**/api/voice/capabilities', route => route.fulfill({ json: { providers: [{ id: 'dashscope', can_enroll: true, can_import_id: true, sample_transport: 'public_url_required', sample_hints: { min_sec: 3, max_sec: 30 } }] } }))
  await openStudioView(page, '声音库')
  await openStudioView(page, '声音克隆')
  await page.getByText('当前服务尚未配置录音传输，暂时无法提取音色。可展开选项切换服务，或导入已有音色 ID。', { exact: true }).waitFor()
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  await page.locator('.voice-upload-dropzone input').setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: cloneFixtureWav() })
  await page.getByRole('button', { name: '试听当前样本' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '开始提取音色', exact: true }).isDisabled(), true)
  assert.equal(submissions, 0)
  await captureCloneEvidence(page, 'clone-transport-blocked')
})

test('clone retries retained audio then opens the saved voice in the gallery', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  const requests = []
  const profiles = []
  await page.route('**/api/voice/profiles', route => route.fulfill({ json: { profiles, active: {} } }))
  await page.route('**/api/voice/clone', route => {
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) return route.fulfill({ status: 503, json: { error: '测试服务暂时不可用，请重试' } })
    const profile = { id: 'qa-clone', label: '验收音色', provider: 'dashscope', status: 'ready', source: 'upload', remote_voice_id: 'fixture-only', has_preview: false }
    profiles.push(profile)
    return route.fulfill({ json: { status: 'ok', profile } })
  })
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  await page.locator('.voice-upload-dropzone input').setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: cloneFixtureWav() })
  await page.locator('.voice-recorded-clone-form input').first().fill('验收音色')
  const submit = page.getByRole('button', { name: '开始提取音色', exact: true })
  await submit.click()
  await page.getByRole('alert').filter({ hasText: '测试服务暂时不可用' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '试听当前样本' }).isVisible(), true)
  await submit.click()
  await page.getByRole('button', { name: '去声音库试听与使用', exact: true }).waitFor()
  await captureCloneEvidence(page, 'clone-saved')
  await page.getByRole('button', { name: '去声音库试听与使用', exact: true }).click()
  await page.locator('#studio-panel-gallery:not([hidden])').waitFor()
  await page.getByRole('listitem').filter({ hasText: '验收音色' }).waitFor()
  await captureCloneEvidence(page, 'clone-gallery')
  assert.equal(requests.length, 2)
  assert.equal(requests[0].sample_data_url, requests[1].sample_data_url)
  assert.equal(requests[1].label, '验收音色')
  assert.equal(requests[1].provider, 'dashscope')
  assert.ok(Buffer.from(requests[1].sample_data_url.split(',')[1], 'base64').length > 44)
})

test('clone checks real PCM locally, blocks silence and corrupt files, and restores a valid sample', { timeout: 60000 }, async t => {
  const page = await openClone(t)
  let submissions = 0
  await page.route('**/api/voice/clone', route => { submissions++; return route.fulfill({ status: 500, json: { error: 'not expected' } }) })
  await page.getByRole('tab', { name: '上传音频', exact: true }).click()
  const upload = page.locator('.voice-upload-dropzone input')
  const silence = cloneFixtureWav(); silence.fill(0, 44)
  await upload.setInputFiles({ name: 'silent.wav', mimeType: 'audio/wav', buffer: silence })
  await page.getByText('录音几乎没有声音，请检查麦克风后重新录制。', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '开始提取音色', exact: true }).isDisabled(), true)
  assert.equal(submissions, 0)
  await page.getByLabel('更换克隆样本').setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('not an audio file') })
  await page.getByText('无法解码这段音频，请重新录音或换成 WAV、MP3 文件。', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '开始提取音色', exact: true }).isDisabled(), true)
  await page.getByLabel('更换克隆样本').setInputFiles({ name: 'valid.wav', mimeType: 'audio/wav', buffer: cloneFixtureWav() })
  await page.getByText('基础信号检查完成', { exact: true }).waitFor()
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === '开始提取音色' && !button.disabled))
  assert.equal(submissions, 0, 'sample checks must not upload or submit audio')
})
