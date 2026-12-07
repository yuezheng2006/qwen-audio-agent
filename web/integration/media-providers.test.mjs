import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";
test(
  "studio dubbing: provider selection excludes incompatible and draft voices",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 640, height: 800 } });
    let profiles = [];
    const jobs = [];
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/api/voice/profiles", (r) =>
      r.fulfill({ json: { profiles } }),
    );
    await p.route("**/api/media/assets", (r) =>
      r.fulfill({ json: { source_ref: "/tmp/mock.wav" } }),
    );
    await p.route("**/api/media/jobs", (r) => {
      jobs.push(r.request().postDataJSON());
      return r.fulfill({
        json: {
          job: {
            id: "mock",
            status: "failed",
            error: "仅验证请求，不调用模型",
          },
        },
      });
    });
    await openStudio(p, fixture.url);
    await openStudioView(p, "视频配音");
    await p.getByLabel("选择配音媒体").setInputFiles({
      name: "中文.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from("mock"),
    });
    assert.equal(await p.getByLabel("配音声音").inputValue(), "system-default");
    assert(
      await p
        .getByRole("button", { name: "开始配音", exact: true })
        .isEnabled(),
    );
    await p.getByRole("button", { name: "开始配音", exact: true }).click();
    await p.getByText("仅验证请求，不调用模型", { exact: true }).waitFor();
    assert.equal(jobs[0].voice_profile_id, "system-default");
    assert.deepEqual(jobs[0].synthesis_options, { ttsProvider: "piper" });
    await p.getByLabel("配音引擎").selectOption("dashscope");
    assert.equal(await p.getByLabel("配音声音").inputValue(), "");
    assert(
      await p
        .getByRole("button", { name: "开始配音", exact: true })
        .isDisabled(),
    );
    profiles = [
      {
        id: "cloud-voice",
        label: "云端测试",
        provider: "dashscope",
        status: "confirmed",
      },
      {
        id: "local-voice",
        label: "本地测试",
        provider: "voicebox",
        status: "ready",
      },
      {
        id: "draft-voice",
        label: "草稿不可用",
        provider: "dashscope",
        status: "draft",
      },
    ];
    await openStudioView(p, "合成");
    await openStudioView(p, "视频配音");
    await p.waitForFunction(() =>
      document.querySelector('select option[value="cloud-voice"]'),
    );
    assert.equal(await p.getByLabel("配音声音").inputValue(), "cloud-voice");
    assert.deepEqual(
      await p.getByLabel("配音声音").locator("option").allTextContents(),
      ["云端测试"],
    );
    await p.getByLabel("配音引擎").selectOption("voicebox");
    assert.equal(await p.getByLabel("配音声音").inputValue(), "local-voice");
    assert.deepEqual(
      await p.getByLabel("配音声音").locator("option").allTextContents(),
      ["本地测试"],
    );
    const secondSubmission = p.waitForResponse(response => new URL(response.url()).pathname === "/api/media/jobs" && response.request().method() === "POST");
    await p.getByRole("button", { name: "开始配音", exact: true }).click();
    await secondSubmission;
    await p.getByText("仅验证请求，不调用模型", { exact: true }).waitFor();
    assert.equal(jobs[1].voice_profile_id, "local-voice");
    assert.equal(jobs[1].synthesis_options.ttsProvider, "voicebox");
    await p.getByLabel("配音引擎").selectOption("piper");
    assert.equal(await p.getByLabel("配音声音").inputValue(), "system-default");
    assert.deepEqual(errors, []);
  },
);

test('studio dubbing: result fetch recovers and exports a local blob instead of relative API media URLs', { timeout: 90000 }, async t => {
  const fixture = await browserFixture(t)
  const p = await fixture.browser.newPage({ viewport: { width: 640, height: 800 } })
  let fail = true
  await p.route('**/api/voice/profiles', r => r.fulfill({ json: { profiles: [] } }))
  await p.route('**/api/media/assets', r => r.fulfill({ json: { source_ref: '/tmp/isolated.wav' } }))
  await p.route('**/api/media/jobs', r => r.fulfill({ json: { job: { id: 'result-blob', status: 'completed' } } }))
  await p.route('**/api/media/jobs/result-blob/output', r => fail
    ? r.fulfill({ status: 503, body: 'fixture unavailable' })
    : r.fulfill({ contentType: 'audio/wav', body: Buffer.from('RIFF-fixture-result') }))
  await openStudio(p, fixture.url)
  await openStudioView(p, '视频配音')
  await p.getByLabel('选择配音媒体').setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('isolated') })
  await p.getByRole('button', { name: '开始配音', exact: true }).click()
  await p.getByText('无法获取配音结果（503），请重试。', { exact: true }).waitFor()
  fail = false
  await p.getByRole('button', { name: '重新获取配音结果', exact: true }).click()
  const link = p.getByRole('link', { name: '下载配音结果', exact: true })
  await link.waitFor()
  assert.match(await link.getAttribute('href'), /^blob:/)
  assert.match(await p.locator('.media-output-preview audio').getAttribute('src'), /^blob:/)
  const downloaded = p.waitForEvent('download')
  await link.click()
  assert.equal((await downloaded).suggestedFilename(), '配音结果.wav')
})

test('studio dubbing: failed timing report edits and regenerates one segment', { timeout: 90000 }, async t => {
  const fixture = await browserFixture(t)
  const p = await fixture.browser.newPage({ viewport: { width: 640, height: 800 } })
  const errors = []
  p.on('pageerror', error => errors.push(error.message))
  await p.route('**/api/voice/profiles', r => r.fulfill({ json: { profiles: [] } }))
  await p.route('**/api/media/assets', r => r.fulfill({ json: { source_ref: '/tmp/mock.wav' } }))
  await p.route('**/api/media/jobs', r => r.fulfill({ json: { job: {
    id: 'timing-job', status: 'failed', error: '配音超出片段时长', review: {},
    quality: [{ segmentId: 's1', text: '很长的译文', startMs: 0, endMs: 1000, audioDurationMs: 2000, targetDurationMs: 1000, status: 'overflow', refinement: 'unchanged' }],
  } } }))
  let request
  await p.route('**/api/media/jobs/timing-job/segments/s1/regenerate', r => {
    request = r.request().postDataJSON()
    return r.fulfill({ json: { job: { id: 'revised-job', status: 'failed', error: '测试重生成任务已提交' } } })
  })
  await openStudio(p, fixture.url)
  await openStudioView(p, '视频配音')
  await p.getByLabel('选择配音媒体').setInputFiles({ name: 'sample.wav', mimeType: 'audio/wav', buffer: Buffer.from('mock') })
  await p.getByRole('button', { name: '开始配音', exact: true }).click()
  await p.getByText('超出可用时长，请精简译文', { exact: false }).waitFor()
  await p.getByLabel('修改此片段译文').fill('短译文')
  await p.getByRole('button', { name: '仅重新生成此片段并合成', exact: true }).click()
  await p.getByText('测试重生成任务已提交', { exact: true }).waitFor()
  assert.deepEqual(request, { text: '短译文' })
  assert.deepEqual(errors, [])
})
