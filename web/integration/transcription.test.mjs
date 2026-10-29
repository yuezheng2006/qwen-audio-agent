import test from "node:test";
import { text as streamText } from "node:stream/consumers";
import assert from "node:assert/strict";
import { browserFixture } from "./browser-fixture.mjs";

async function openStudio(page, url) {
  await page.route('**/study-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    const { default: TranscriptionPanel } = await import('/src/TranscriptionPanel.jsx');
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    const root = ReactDOM.createRoot(document.getElementById('root'));
    window.showTranscription = open => root.render(React.createElement(TranscriptionPanel, { open }));
    window.showTranscription(true);
  </script></body></html>` }))
  await page.goto(`${url}/study-fixture`)
  await page.getByLabel('选择转录媒体').waitFor({ state: 'attached' })
}
async function openStudioView(page, name) {
  await page.evaluate(open => window.showTranscription(open), name === '音频转录')
}

test(
  "studio transcription: upload, poll, export TXT and SRT, retain results and recover failure",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on("pageerror", (e) => { errors.push(e.message); console.error(e.message); });
    let preflightBlocked = true;
    let uploads = 0;
    await p.route('**/api/media/transcription/readiness', route => route.fulfill({ json: { canSubmit: !preflightBlocked, checks: preflightBlocked ? [{ id: 'ffmpeg', status: 'blocked', message: 'FFmpeg 不可用', action: '安装后重新检查' }] : [], verifiedInference: false } }));
    let extensionChecks = 0;
    p.on("request", request => { if (request.url().includes("media/transcription/providers")) extensionChecks++; });
    let posted;
    let filename;
    let attempts = 0;
    let mode = "success";
    await p.route("**/api/media/assets", (r) => {
      uploads++;
      filename = r.request().headers()["x-media-filename"];
      return r.fulfill({ json: { source_ref: "/tmp/mock.wav" } });
    });
    await p.route("**/api/media/jobs", (r) => {
      posted = r.request().postDataJSON();
      return r.fulfill({
        json: { job: { id: "transcribe-1", status: "queued" } },
      });
    });
    await p.route("**/api/media/jobs/transcribe-1", (r) =>
      r.fulfill({
        json: {
          job:
            mode === "failure"
              ? {
                  id: "transcribe-1",
                  status: "failed",
                  error: "识别服务测试失败",
                }
              : {
                  id: "transcribe-1",
                  status: ++attempts === 1 ? "running" : "completed",
                  transcript: {
                    language: "zh-CN",
                    segments: [
                      {
                        id: "1",
                        startMs: 0,
                        endMs: 1234,
                        text: "中文转录结果",
                      },
                    ],
                  },
                },
        },
      }),
    );
    await openStudio(p, fixture.url);
    await openStudioView(p, "音频转录");
    assert.equal(await p.getByLabel("配音声音").count(), 0);
    await p.getByLabel("选择转录媒体").setInputFiles({
      name: "wrong.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("no"),
    });
    await p.getByText("请选择支持的视频或音频格式。").waitFor();
    assert(
      await p
        .getByRole("button", { name: "开始转录", exact: true })
        .isDisabled(),
    );
    await p.getByLabel("选择转录媒体").setInputFiles({
      name: "中文测试.wav",
      mimeType: "audio/wav",
      buffer: (() => {
        const wav = Buffer.alloc(44 + 16000 * 2 * 2);
        wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
        wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28);
        wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
        wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
        return wav;
      })(),
    });
    await p.getByRole("button", { name: "开始转录", exact: true }).click();
    await p.getByText('请完成以下准备，素材和设置已保留。', { exact: true }).waitFor();
    assert.equal(uploads, 0);
    await p.getByText('中文测试.wav', { exact: true }).waitFor();
    preflightBlocked = false;
    await p.getByRole('button', { name: '开始转录', exact: true }).click();
    await p.getByRole("button", { name: "正在转录…", exact: true }).waitFor();
    assert(await p.getByLabel("选择转录媒体").isDisabled());
    assert.equal(filename, encodeURIComponent("中文测试.wav"));
    assert.deepEqual(posted, {
      mode: "transcribe",
      filename: "中文测试.wav",
      source_ref: "/tmp/mock.wav",
      source_language: "auto",
      transcription_options: { provider: "configured" },
    });
    await p.getByLabel("转录文稿").waitFor();
    assert.equal(await p.getByLabel("转录文稿").inputValue(), "中文转录结果");
    const study = p.getByRole('region', { name: '转录学习' });
    await p.getByLabel('搜索文稿').fill('不存在');
    assert.equal(await study.getByRole('button', { name: '记笔记', exact: true }).count(), 0);
    await p.getByLabel('搜索文稿').fill('中文');
    await study.getByRole('button', { name: '回听 00:00:00', exact: true }).click();
    await p.waitForFunction(() => { const media = document.querySelector('[aria-label="原始素材播放器"]'); return media && !media.paused && media.readyState >= 2; });
    const originalSource = await p.getByLabel('原始素材播放器').getAttribute('src');
    await study.getByRole('button', { name: '记笔记', exact: true }).click();
    await p.getByLabel('学习笔记', { exact: true }).fill('需要复习的观点');
    await p.getByRole('button', { name: '保存笔记' }).click();
    const notesDownload = p.waitForEvent('download');
    await p.getByRole('button', { name: '下载学习笔记' }).click();
    assert.match(await streamText(await (await notesDownload).createReadStream()), /00:00:00[\s\S]*中文转录结果[\s\S]*需要复习的观点/);
    const txtPromise = p.waitForEvent("download");
    await p.getByRole("button", { name: "下载 TXT 文稿" }).click();
    const txt = await txtPromise;
    assert.equal(txt.suggestedFilename(), "中文测试.txt");
    assert.match(
      await streamText(await txt.createReadStream()),
      /中文转录结果/,
    );
    const srtPromise = p.waitForEvent("download");
    await p.getByRole("button", { name: "下载 SRT 字幕" }).click();
    const srt = await srtPromise;
    assert.equal(srt.suggestedFilename(), "中文测试.srt");
    assert.match(
      await streamText(await srt.createReadStream()),
      /00:00:00,000 --> 00:00:01,234\n中文转录结果/,
    );
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await openStudioView(p, "合成");
    await openStudioView(p, "音频转录");
    assert.equal(await p.getByLabel("转录文稿").inputValue(), "中文转录结果");
    assert.equal(extensionChecks, 0, 'default workflow must not check optional CLI');
    assert.equal(await p.getByLabel('转录引擎', { exact: true }).isVisible(), false);
    await p.getByText('字幕排版设置',{exact:true}).click();
    await p.getByLabel('每行最多字数').fill('4');
    await p.getByLabel('每条最多行数').selectOption('1');
    await p.getByRole('button', { name: '应用字幕排版' }).click();
    await p.getByRole('status').filter({ hasText: '保留整句时间' }).waitFor();
    await p.getByText('校对字幕（1 条）').click();
    assert.equal(await p.getByLabel('字幕 1 结束秒').inputValue(), '1.234');
    await p.getByLabel('字幕 1 文字').fill('这是校对后的字幕');
    const editedDownload = p.waitForEvent('download');
    await p.getByRole('button', { name: '下载 VTT 字幕' }).click();
    assert.match(await streamText(await (await editedDownload).createReadStream()), /00:00:00.000 --> 00:00:01.234\n这是校对后的字幕/);
    mode = "failure";
    await p.getByRole("button", { name: "开始转录", exact: true }).click();
    await p.getByText("识别服务测试失败", { exact: true }).waitFor();
    assert(
      await p
        .getByRole("button", { name: "开始转录", exact: true })
        .isEnabled(),
    );
    assert.equal(await p.getByLabel('字幕 1 文字').inputValue(), '这是校对后的字幕');
    await p.getByLabel('选择转录媒体').setInputFiles({ name: '另一份素材.wav', mimeType: 'audio/wav', buffer: Buffer.from('isolated new material') });
    assert.equal(await p.getByLabel('字幕 1 文字').inputValue(), '这是校对后的字幕');
    const retainedDownload = p.waitForEvent('download');
    await p.getByRole('button', { name: '下载 VTT 字幕' }).click();
    const retained = await retainedDownload;
    assert.equal(retained.suggestedFilename(), '中文测试.vtt');
    assert.match(await streamText(await retained.createReadStream()), /这是校对后的字幕/);
    assert.equal(await p.getByLabel('原始素材播放器').getAttribute('src'), originalSource);
    await study.getByText('需要复习的观点', { exact: true }).waitFor();
    await p.route('**/api/media/transcription/providers', route => route.fulfill({ json: { providers: [{ id: 'autosubs', installed: true, message: 'AutoSubs 已安装' }] } }));
    await p.getByText('高级扩展（可选）', { exact: true }).click();
    await p.getByLabel('转录引擎', { exact: true }).selectOption('autosubs');
    await p.getByText('AutoSubs 已安装', { exact: true }).waitFor();
    assert.equal(await p.getByLabel('允许 AutoSubs 在模型缺失时自动下载（可能较大）').isChecked(), false);
    assert.equal(await p.getByRole('button', { name: '开始转录', exact: true }).isEnabled(), false);
    await p.reload();
    await p.getByLabel('转录文稿').waitFor();
    assert.equal(await p.getByLabel('转录文稿').inputValue(), '这是校对后的字幕');
    await p.getByRole('region', { name: '转录学习' }).getByText('需要复习的观点', { exact: true }).waitFor();
    assert.equal(await p.getByLabel('原始素材播放器').count(), 0);
    await p.getByRole('button', { name: '清除本机转录草稿' }).click();
    await p.reload();
    assert.equal(await p.getByLabel('转录文稿').count(), 0);
    assert.deepEqual(errors, []);
  },
);

test('saved transcription history opens completed results and explains interrupted jobs without resubmitting', { timeout: 90000 }, async t => {
  const fixture = await browserFixture(t)
  const page = await fixture.browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let submissions = 0
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/api/media/')) submissions++ })
  await page.route('**/api/media/jobs?*', route => route.fulfill({ json: { jobs: [
    { id: 'media_saved', filename: '会议纪要.wav', status: 'completed', createdAt: 100000 },
    { id: 'media_interrupted', filename: '中断录音.wav', status: 'failed', errorCode: 'media_job_interrupted', createdAt: 90000 },
  ] } }))
  await page.route('**/api/media/jobs/media_saved', route => route.fulfill({ json: { job: { id: 'media_saved', filename: '会议纪要.wav', status: 'completed', transcript: { segments: [{ id: 's1', startMs: 0, endMs: 1000, text: '重启后仍能找到这份文稿。' }] } } } }))
  await page.route('**/api/media/jobs/media_interrupted', route => route.fulfill({ json: { job: { id: 'media_interrupted', status: 'failed', errorCode: 'media_job_interrupted', error: '服务已重启，任务已中断。请确认后重新提交，不会自动重试。' } } }))
  await openStudio(page, fixture.url)
  await page.getByText(/最近转录任务/).click()
  await page.getByRole('button', { name: /会议纪要.wav/ }).click()
  await page.getByText('重启后仍能找到这份文稿。', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: /中断录音.wav/ }).click()
  await page.getByText(/服务已重启，任务已中断/).waitFor()
  assert.equal(submissions, 0)
  assert.deepEqual(errors, [])
})
