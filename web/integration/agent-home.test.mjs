import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture } from "./browser-fixture.mjs";

test(
  "client Agent home: examples only fill drafts, preserve attachments and navigate capability entries",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    const page = await browser.newPage({
      viewport: { width: 980, height: 800 },
    });
    const writes = [];
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method()))
        writes.push(request.url());
    });
    await page.route("**/api/domain", (route) =>
      route.fulfill({ json: { documents: [] } }),
    );
    await page.addInitScript(() => {
      window.observedSubmits = 0;
      document.addEventListener(
        "submit",
        () => {
          window.observedSubmits += 1;
        },
        true,
      );
    });
    await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
    assert.equal(
      await page
        .getByRole("button", { name: "对话", exact: true })
        .getAttribute("aria-current"),
      "page",
    );
    const composer = page.locator(".multimodal-composer");
    const draft = composer.locator("textarea");
    await composer.locator("input[type=file]").setInputFiles({
      name: "测试资料.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("隔离附件"),
    });
    await composer
      .getByRole("button", { name: "移除附件", exact: true })
      .waitFor();
    const drafts = [];
    for (const name of ["继续聊", "本地文件任务", "记忆偏好", "资料问答"]) {
      const previous = await draft.inputValue();
      await page
        .getByRole("button")
        .filter({ has: page.getByText(name, { exact: true }) })
        .click();
      await page.waitForFunction(
        (previous) =>
          document.querySelector(".multimodal-composer textarea").value !==
          previous,
        previous,
      );
      const value = await draft.inputValue();
      assert(value.length > 0, `${name} must fill a draft`);
      drafts.push(value);
      assert.equal(
        await draft.evaluate((element) => document.activeElement === element),
        true,
      );
      assert.equal(
        await composer
          .getByRole("button", { name: "移除附件", exact: true })
          .count(),
        1,
      );
    }
    assert.equal(new Set(drafts).size, 4);
    assert.equal(await page.evaluate(() => window.observedSubmits), 0);
    assert.deepEqual(writes, []);
    assert.equal(await composer.getByRole("alert").count(), 0);
    await page.locator(".agent-experience-links").getByRole("button", { name: "合成", exact: true }).click();
    await page.locator("#studio-panel-launchpad:not([hidden])").waitFor();
    await page.getByRole("button", { name: "对话", exact: true }).click();
    await page.getByRole("button", { name: "模型与配置", exact: true }).click();
    await page.locator("#studio-panel-catalogue:not([hidden])").waitFor();
    await page.getByRole("button", { name: "对话", exact: true }).click();
    await page.getByRole("button", { name: "资料库", exact: true }).click();
    await page
      .getByRole("complementary", { name: "资料库", exact: true })
      .waitFor();
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  },
);

test(
  "client Agent home: voice and task readiness stay separate and memory inspection is read-only with retry",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    for (const [backend, expected] of [
      [{ kind: "none", enabled: false, ok: true }, "未配置"],
      [{ kind: "acp", status: "failed", ok: false }, "启动失败"],
      [{ kind: "acp", status: "ready", ok: true }, "已就绪"],
    ]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      let reads = 0;
      let memoryAvailable = false;
      const writes = [];
      await page.route("**/api/health", (route) =>
        route.fulfill({ json: { ok: true, backend, realtimeProviders: [] } }),
      );
      await page.route("**/api/memory?*", (route) => {
        reads += 1;
        assert.equal(route.request().method(), "GET");
        const requestUrl = new URL(route.request().url());
        assert.equal(requestUrl.searchParams.get("scope"), "all");
        assert.equal(requestUrl.searchParams.get("limit"), "64");
        return memoryAvailable
          ? route.fulfill({
              json: {
                documents: [{ id: "user_document", scope: "user", format: "markdown", content: "我偏好中文简洁回答。" }],
              },
            })
          : route.fulfill({ status: 503, json: { error: "test offline" } });
      });
      page.on("request", (request) => {
        if (!["GET", "HEAD", "OPTIONS"].includes(request.method()))
          writes.push(request.url());
      });
      await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
      const home = page.getByRole("region", { name: "聆界双 Agent 工作空间" });
      await home.getByText("连接与能力", { exact: true }).click();
      const voice = home
        .locator(".agent-experience-line")
        .filter({ has: page.getByText("语音 Agent", { exact: true }) });
      const agent = home
        .locator(".agent-experience-line")
        .filter({ has: page.getByText("本地 AI Agent", { exact: true }) });
      await voice.getByText(/^(待连接|连接异常)$/).waitFor();
      await agent.getByText(expected, { exact: true }).waitFor();
      assert.equal(reads, 0, "memory is loaded only on demand");
      await home.getByRole("button", { name: "查看记忆", exact: true }).click();
      await home
        .getByRole("alert")
        .filter({ hasText: "暂时无法读取记忆" })
        .waitFor();
      memoryAvailable = true;
      await home.getByRole("button", { name: "刷新记忆", exact: true }).click();
      await home.getByText("我偏好中文简洁回答。", { exact: true }).waitFor();
      assert.equal(reads, 2);
      assert.equal(await home.getByRole("alert").count(), 0);
      for (const width of [320, 390, 640, 980, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `Agent home overflow at ${width}`,
        );
        if (width <= 860) {
          const rail = page.getByRole("complementary", { name: "工作区导航" });
          assert(
            await rail.isVisible(),
            `navigation must remain visible at ${width}`,
          );
          const input = page.getByRole("textbox", {
            name: "对话输入",
            exact: true,
          });
          await input.scrollIntoViewIfNeeded();
          const inputBox = await input.boundingBox();
          const railBox = await rail.boundingBox();
          assert(
            inputBox.y + inputBox.height <= railBox.y,
            `composer covered by navigation at ${width}`,
          );
        }
      }
      await home.getByRole("button", { name: "查看记忆", exact: true }).click();
      assert.equal(
        await home.getByText("我偏好中文简洁回答。", { exact: true }).count(),
        0,
      );
      assert.deepEqual(writes, []);
      await page.close();
    }
  },
);
