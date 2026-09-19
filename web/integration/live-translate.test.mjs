import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test("studio live translate: setup card switches modes and keeps start in view", {
  timeout: 60000,
}, async t => {
  const fixture = await browserFixture(t);
  const page = await fixture.browser.newPage({ viewport: { width: 980, height: 720 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await openStudio(page, fixture.url);
  await openStudioView(page, "翻译");
  await page.locator("#studio-panel-translate:not([hidden])").waitFor();
  await page.getByRole("heading", { name: "实时翻译", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "开启麦克风", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "单向听译" }).getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "双向对话" }).click();
  assert.equal(await page.getByRole("button", { name: "双向对话" }).getAttribute("aria-pressed"), "true");
  await page.getByText("两个人不共享一种语言时，按住各自一侧说话。", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("收音").count(), 0);
  await page.getByRole("button", { name: "单向听译" }).click();
  assert.equal(await page.getByLabel("同传模型").count(), 1);
  assert.equal(await page.getByLabel("同传模型").getByRole("radio", { name: "Qwen3.8" }).getAttribute("aria-checked"), "true");
  await page.getByLabel("同传模型").getByRole("radio", { name: "Qwen3.5" }).click();
  assert.equal(await page.getByLabel("同传模型").getByRole("radio", { name: "Qwen3.5" }).getAttribute("aria-checked"), "true");
  await page.getByLabel("同传模型").getByRole("radio", { name: "级联" }).click();
  await page.getByLabel("语速").getByRole("radio", { name: "均衡" }).click();
  const startBox = await page.getByRole("button", { name: "开始翻译", exact: true }).boundingBox();
  const targetBox = await page.getByRole("button", { name: "中文" }).boundingBox();
  assert.ok(startBox && startBox.x >= 0 && startBox.x + startBox.width <= 980);
  assert.ok(startBox.y >= 0 && startBox.y + startBox.height <= 720);
  assert.ok(targetBox && targetBox.x >= 0 && targetBox.x + targetBox.width <= 980);
  assert.ok(targetBox.y >= 0 && targetBox.y + targetBox.height <= 720);
  assert.equal(await page.getByRole("button", { name: "开始翻译", exact: true }).isVisible(), true);
  const fit = await page.locator("#studio-panel-translate:not([hidden])").evaluate(el => {
    const studio = el.closest(".workspace-voice-studio");
    return {
      panel: el.scrollHeight <= el.clientHeight + 2,
      studio: !studio || studio.scrollHeight <= studio.clientHeight + 2,
    };
  });
  assert.equal(fit.panel, true);
  assert.equal(fit.studio, true);
  await page.getByLabel("输出").getByRole("radio", { name: "只显示文字" }).click();
  assert.equal(await page.getByLabel("朗读音色").count(), 0);
  const speakAll = page.getByRole("button", { name: "朗读译文", exact: true });
  assert.equal(await speakAll.count(), 1);
  assert.equal(await speakAll.isDisabled(), true);
  await page.getByLabel("输出").getByRole("radio", { name: "语音加字幕" }).click();
  await page.getByRole("list", { name: "翻译管线" }).waitFor();
  await page.getByRole("button", { name: "开始翻译", exact: true }).click();
  await page.getByRole("alert").waitFor();
  assert.deepEqual(errors, []);
});
