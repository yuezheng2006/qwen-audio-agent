import test from "node:test";
import { text as streamText } from "node:stream/consumers";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "studio transcription: upload, poll, export TXT and SRT, retain results and recover failure",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let extensionChecks = 0;
    p.on("request", request => { if (request.url().includes("media/transcription/providers")) extensionChecks++; });
    let posted;
    let filename;
    let attempts = 0;
    let mode = "success";
    await p.route("**/api/media/assets", (r) => {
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
      buffer: Buffer.from("mock"),
    });
    await p.getByRole("button", { name: "开始转录", exact: true }).click();
    await p.getByRole("button", { name: "正在转录…", exact: true }).waitFor();
    assert(await p.getByLabel("选择转录媒体").isDisabled());
    assert.equal(filename, encodeURIComponent("中文测试.wav"));
    assert.deepEqual(posted, {
      mode: "transcribe",
      source_ref: "/tmp/mock.wav",
      source_language: "auto",
      transcription_options: { provider: "configured" },
    });
    await p.getByLabel("转录文稿").waitFor();
    assert.equal(await p.getByLabel("转录文稿").inputValue(), "中文转录结果");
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
    assert.deepEqual(errors, []);
  },
);
