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
  assert.equal(await page.getByLabel("翻译场景").count(), 0);
  assert.equal(await page.getByLabel("同传模型").count(), 0);
  await page.getByText("双语同屏 · Qwen3.8 · 语音加字幕", { exact: true }).waitFor();
  await page.getByRole("button", { name: "选项", exact: true }).click();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "双语同屏" }).waitFor();
  assert.equal(await page.getByLabel("翻译场景").getByRole("radio", { name: "双语同屏" }).getAttribute("aria-checked"), "true");
  await page.getByText("原文和译文成对出现，边听边核对。", { exact: true }).waitFor();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "说话人归属" }).click();
  await page.getByText("多人交替发言时，每句话标出是谁在说，译文尽量保留原声。", { exact: true }).waitFor();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "术语消歧" }).click();
  await page.getByText("用人名和术语热词，把同音词按前文译准。", { exact: true }).waitFor();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "双语同屏" }).click();
  const demo = page.getByRole("button", { name: "加载官方示例", exact: true });
  assert.equal(await demo.count(), 1);
  await demo.click();
  const official = page.locator("#studio-panel-translate video");
  await official.waitFor();
  assert.match(await official.getAttribute("src"), /demo_long_context_v3\.mp4$/);
  await page.getByText("官方精彩演示 · 双语同步输出", { exact: true }).waitFor();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "说话人归属" }).click();
  await page.getByText("官方精彩演示 · 说话人归属与音色克隆", { exact: true }).waitFor();
  assert.match(await official.getAttribute("src"), /demo_speaker_clone_v3\.mp4$/);
  await page.getByRole("button", { name: "关闭示例", exact: true }).click();
  await page.getByText("开始后，每句话会标出说话人。", { exact: true }).waitFor();
  await page.getByLabel("翻译场景").getByRole("radio", { name: "双语同屏" }).click();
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
