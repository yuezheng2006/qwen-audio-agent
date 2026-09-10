import test from "node:test";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { buffer as streamBuffer } from "node:stream/consumers";
import { DEMO_SCENARIOS } from "../src/demo-catalog.js";
import { browserFixture } from "./browser-fixture.mjs";

function recordWrites(page) {
  const writes = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname.startsWith("/api/") &&
      !["GET", "HEAD", "OPTIONS"].includes(request.method())
    )
      writes.push({ method: request.method(), url: request.url() });
  });
  return writes;
}

async function assertDownload(link, page) {
  const downloading = page.waitForEvent("download");
  await link.click();
  const download = await downloading;
  const bytes = await streamBuffer(await download.createReadStream());
  assert(bytes.length > 0, `${download.suggestedFilename()} is empty`);
  assert.doesNotMatch(
    bytes.subarray(0, 200).toString("utf8"),
    /<!doctype html|<html[\s>]/i,
    "download must not contain SPA fallback HTML",
  );
  const filename = download.suggestedFilename();
  if (/\.wav$/i.test(filename)) {
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString(), "WAVE");
  } else if (/\.mp4$/i.test(filename)) {
    assert.equal(bytes.subarray(4, 8).toString(), "ftyp");
  } else if (/\.zip$/i.test(filename)) {
    assert.equal(bytes.subarray(0, 2).toString(), "PK");
  } else if (/\.(txt|md|json|srt|csv)$/i.test(filename)) {
    assert(bytes.toString("utf8").trim().length > 0);
    assert(
      !bytes.toString("utf8").includes("\uFFFD"),
      "text download must be UTF-8",
    );
  }
  return filename;
}

async function chooseScenario(dialog, title) {
  const button = dialog
    .getByRole("navigation", { name: "演示场景" })
    .getByRole("button")
    .filter({ hasText: title });
  await button.click();
  await dialog.getByRole("heading", { name: title, exact: true }).waitFor();
  assert.equal(await button.getAttribute("aria-pressed"), "true");
}

test(
  "client demos: every scenario previews real bundled assets and dialog keeps focus and scroll within narrow screens",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    const writes = recordWrites(page);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let failPreview = true;
    await page.route(
      "**/demos/lingora/text/03-qinghe-registrations.csv",
      (route) => {
        if (!failPreview) return route.fallback();
        failPreview = false;
        return route.fulfill({ status: 503, body: "temporary test failure" });
      },
    );
    await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
    const opener = page.getByRole("button", {
      name: "样本与演示",
      exact: true,
    });
    await opener.click();
    const dialog = page.getByRole("dialog", {
      name: "样本与演示",
      exact: true,
    });
    await mkdir('/tmp/lingora-demo-redesign-qa', { recursive: true });
    await page.screenshot({ path: '/tmp/lingora-demo-redesign-qa/default.png' });
    const scenarios = DEMO_SCENARIOS.map(item => item.title);
    assert.equal(
      await dialog
        .getByRole("navigation", { name: "演示场景" })
        .getByRole("button")
        .count(),
      scenarios.length,
    );
    const downloaded = new Set();
    let mediaPreviews = 0;
    for (const title of scenarios) {
      await chooseScenario(dialog, title);
      await dialog
        .getByRole("heading", { name: "核对结果", exact: true })
        .waitFor();
      const preview = dialog
        .getByRole("button", { name: "预览", exact: true })
        .first();
      if (await preview.count()) {
        await preview.click();
        if (title === "让助手接任务，再继续聊天") {
          await dialog
            .getByRole("alert")
            .filter({ hasText: "样本暂时无法读取" })
            .waitFor();
          await preview.click();
        }
        await page.waitForFunction(() => {
          const input = document.querySelector('[aria-label="样本文字预览"]');
          return input?.value && input.value !== "正在读取样本…";
        });
        assert.equal(
          await dialog
            .getByRole("textbox", { name: "样本文字预览" })
            .getAttribute("readonly"),
          "",
        );
        assert.equal(await dialog.getByRole("alert").count(), 0);
      }
      const downloads = dialog.getByRole("link", { name: "下载", exact: true });
      for (let index = 0; index < (await downloads.count()); index += 1) {
        const link = downloads.nth(index);
        const href = await link.getAttribute("href");
        if (downloaded.has(href)) continue;
        downloaded.add(href);
        await assertDownload(link, page);
      }
      const media = dialog.locator("audio,video");
      for (let index = 0; index < (await media.count()); index += 1) {
        const element = media.nth(index);
        assert.equal(await element.getAttribute("controls"), "");
        await element.evaluate((audio) => audio.load());
        await page.waitForFunction(() =>
          [
            ...document.querySelectorAll(".demo-panel audio,.demo-panel video"),
          ].every(
            (media) =>
              media.readyState >= 1 &&
              Number.isFinite(media.duration) &&
              media.duration > 0,
          ),
        );
        if (await element.evaluate((media) => media.tagName === "VIDEO"))
          assert(
            await element.evaluate(
              (video) => video.videoWidth > 0 && video.videoHeight > 0,
            ),
          );
        await element.evaluate((media) => media.play());
        await page.waitForFunction(() =>
          [
            ...document.querySelectorAll(".demo-panel audio,.demo-panel video"),
          ].some((media) => media.currentTime > 0 && !media.paused),
        );
        await element.evaluate((media) => {
          media.pause();
          media.currentTime = 0;
        });
        mediaPreviews += 1;
      }
    }
    assert.equal(mediaPreviews, 2);
    assert(
      downloaded.size >= 12,
      "text, audio, video and subtitle assets must be covered",
    );
    const zip = await assertDownload(
      dialog.getByRole("link", { name: "下载完整样本包", exact: true }),
      page,
    );
    assert.equal(zip, "lingora-demo-kit.zip");
    await chooseScenario(dialog, "让一段中文变成声音");
    await dialog.getByRole("button", { name: "预览", exact: true }).click();
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 640 });
      if (width === 390) { await dialog.locator('.demo-details').evaluate(element => { element.scrollTop = 0 }); await page.screenshot({ path: '/tmp/lingora-demo-redesign-qa/narrow-390.png' }); }
      const dimensions = await dialog.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const detail = element.querySelector(".demo-details");
        const heading = element.querySelector(".demo-heading").getBoundingClientRect();
        const description = element.querySelector(".demo-heading p").getBoundingClientRect();
        const navigation = element.querySelector(".demo-scenes").getBoundingClientRect();
        detail.scrollTop = detail.scrollHeight;
        return {
          x: rect.x,
          right: rect.right,
          y: rect.y,
          bottom: rect.bottom,
          width: innerWidth,
          height: innerHeight,
          overflow: element.scrollWidth > element.clientWidth,
          detailOverflow: detail.scrollWidth > detail.clientWidth,
          scrollable: detail.scrollHeight > detail.clientHeight,
          headingFits: description.bottom <= heading.bottom,
          headingBeforeNavigation: heading.bottom <= navigation.y,
        };
      });
      assert(
        dimensions.x >= 0 &&
          dimensions.right <= dimensions.width &&
          dimensions.y >= 0 &&
          dimensions.bottom <= dimensions.height,
        `${width} dialog outside viewport`,
      );
      assert.equal(
        dimensions.overflow,
        false,
        `${width} dialog horizontal overflow`,
      );
      assert.equal(
        dimensions.detailOverflow,
        false,
        `${width} detail horizontal overflow`,
      );
      assert.equal(dimensions.headingFits, true, `${width} heading text must not overlap navigation`);
      assert.equal(dimensions.headingBeforeNavigation, true, `${width} navigation must follow heading`);
      assert.equal(
        dimensions.scrollable,
        true,
        `${width} detail must scroll without hiding actions`,
      );
    }
    await chooseScenario(dialog, DEMO_SCENARIOS.find(item => item.id === 'models').title);
    assert.equal(await dialog.locator('.demo-details').evaluate(element => element.scrollTop), 0);
    for (let index = 0; index < 18; index += 1) {
      await page.keyboard.press(index < 9 ? "Tab" : "Shift+Tab");
      assert(
        await dialog.evaluate((element) =>
          element.contains(document.activeElement),
        ),
        "keyboard focus must remain inside dialog",
      );
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("button")].some(
          (button) =>
            button.textContent.trim() === "样本与演示" &&
            document.activeElement === button,
        ),
      null,
      { timeout: 2000 },
    );
    assert(
      await opener.evaluate((element) => document.activeElement === element),
      "Escape must restore the entry button focus",
    );
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  },
);

test(
  "client demos: filling conversation and appending narration preserve drafts without executing tasks",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    const page = await browser.newPage({
      viewport: { width: 980, height: 800 },
    });
    const writes = recordWrites(page);
    await page.addInitScript(() => {
      window.demoSubmits = 0;
      document.addEventListener(
        "submit",
        () => {
          window.demoSubmits += 1;
        },
        true,
      );
    });
    await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
    const composer = page.locator(".multimodal-composer");
    await composer
      .locator("input[type=file]")
      .setInputFiles({
        name: "保留附件.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("保留这份资料"),
      });
    await composer
      .getByRole("button", { name: "移除附件", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "样本与演示", exact: true }).click();
    let dialog = page.getByRole("dialog", { name: "样本与演示", exact: true });
    await chooseScenario(dialog, "算清报名人数和实收金额");
    await dialog.getByRole("button", { name: "填入对话", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    const draft = page.getByRole("textbox", { name: "对话输入", exact: true });
    await page.waitForFunction(() =>
      document
        .querySelector('[aria-label="对话输入"]')
        .value.includes("报名状态"),
    );
    assert.match(
      await draft.inputValue(),
      /先展示结果和计算依据，不修改源文件/,
    );
    assert(
      await draft.evaluate((element) => document.activeElement === element),
    );
    assert.equal(
      await composer
        .getByRole("button", { name: "移除附件", exact: true })
        .count(),
      1,
    );
    assert.equal(await composer.getByRole("alert").count(), 0);
    assert.equal(await page.evaluate(() => window.demoSubmits), 0);
    await page.locator(".app-rail").getByRole("button", { name: "合成", exact: true }).click();
    await page.locator("#studio-panel-launchpad:not([hidden])").waitFor();
    const script = page.getByRole("textbox", { name: "文稿", exact: true });
    await script.fill("已有中文文稿，请完整保留。");
    await page.getByRole("button", { name: "样本与演示", exact: true }).click();
    dialog = page.getByRole("dialog", { name: "样本与演示", exact: true });
    await chooseScenario(dialog, "让一段中文变成声音");
    const append = dialog.getByRole("button", {
      name: "带入文稿开始",
      exact: true,
    });
    assert(await append.isEnabled());
    assert.equal(await dialog.getByRole('textbox', { name: '样本文字预览' }).count(), 0);
    let failAppend = true;
    await page.route('**/demos/lingora/text/07-qinghe-narration.txt', route => {
      if (!failAppend) return route.fallback();
      failAppend = false;
      return route.fulfill({ status: 503, body: 'temporary failure' });
    });
    await append.click();
    await dialog.getByRole('status').filter({ hasText: '原文稿未改变' }).waitFor();
    assert.equal(await page.locator('.studio-script-editor').inputValue(), '已有中文文稿，请完整保留。');
    assert(await append.isEnabled());
    const sample = await page.request.get(`${url}/demos/lingora/text/07-qinghe-narration.txt`).then(response => response.text());
    await append.click();
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => document.querySelector(".studio-script-editor").value.length > 30,
    );
    assert(
      (await script.inputValue()).startsWith("已有中文文稿，请完整保留。"),
    );
    assert((await script.inputValue()).includes(sample));
    assert.equal(await page.locator(".studio-history-item").count(), 0);
    await page.getByRole("button", { name: "样本与演示", exact: true }).click();
    dialog = page.getByRole("dialog", { name: "样本与演示", exact: true });
    await chooseScenario(dialog, "把录音变成文字");
    await dialog
      .getByRole("button", { name: "去转录音频", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator("#studio-panel-transcribe:not([hidden])").waitFor();
    assert.equal(await page.evaluate(() => window.demoSubmits), 0);
    assert.deepEqual(writes, []);
  },
);

test('client demos: native preview decodes bundled audio and video while downloads preserve binary files', { timeout: 60000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
  await page.evaluate(() => {
    window.__TAURI_INTERNALS__ = {}
    window.demoDecoded = 0
    const Context = window.AudioContext || window.webkitAudioContext
    window.AudioContext = class extends Context {
      async decodeAudioData(data) {
        const buffer = await super.decodeAudioData(data)
        if (buffer.duration > 0) window.demoDecoded++
        return buffer
      }
    }
  })
  await page.getByRole('button', { name: '样本与演示', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '样本与演示', exact: true })
  await chooseScenario(dialog, DEMO_SCENARIOS.find(item => item.id === 'transcription').title)
  await dialog.getByRole('button', { name: /试听普通话录音样本/ }).click()
  await page.waitForFunction(() => window.demoDecoded === 1)
  assert.equal(await assertDownload(dialog.getByRole('link', { name: '下载', exact: true }).first(), page), 'voice-agent-demo.wav')
  await chooseScenario(dialog, DEMO_SCENARIOS.find(item => item.id === 'dubbing').title)
  const video = dialog.locator('video')
  await video.waitFor()
  assert.match(await video.getAttribute('src'), /^data:video\//)
  await video.evaluate(element => element.load())
  await page.waitForFunction(() => document.querySelector('.demo-panel video')?.videoWidth > 0)
  assert.equal(await assertDownload(dialog.getByRole('link', { name: '下载', exact: true }).first(), page), 'voice-agent-demo.mp4')
})
