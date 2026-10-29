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
    const home = page.getByRole("region", { name: "聆界双 Agent 工作空间" });
    await home.getByText("点按麦克风开始说话", { exact: true }).waitFor();
    assert.equal(await home.getByRole("button", { name: "声音库", exact: true }).count(), 0);
    assert.equal(await home.getByRole("button", { name: "合成", exact: true }).count(), 0);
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
    for (const name of ["继续聊", "本地文件任务", "记住与回忆", "资料问答", "客服办理"]) {
      const previous = await draft.inputValue();
      await page.getByRole("button", { name: "说明", exact: true }).click();
      const guide = page.getByRole("dialog", { name: "对话说明" });
      await guide.getByRole("button", { name, exact: true }).click();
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
    assert.equal(new Set(drafts).size, 5);
    assert.equal(await page.evaluate(() => window.observedSubmits), 0);
    assert.deepEqual(writes, []);
    assert.equal(await composer.getByRole("alert").count(), 0);
    await page.locator(".app-rail").getByRole("button", { name: "播客", exact: true }).click();
    await page.locator("#studio-panel-podcast:not([hidden])").waitFor();
    await page.getByRole("button", { name: "对话", exact: true }).click();
    await page.getByRole("button", { name: "说明", exact: true }).click();
    await page.getByRole("dialog", { name: "对话说明" }).getByRole("button", { name: "模型与配置", exact: true }).click();
    await page.locator("#studio-panel-catalogue:not([hidden])").waitFor();
    await page.getByRole("button", { name: "对话", exact: true }).click();
    await page.getByRole("button", { name: "资料", exact: true }).click();
    await page
      .getByRole("complementary", { name: "资料库", exact: true })
      .waitFor();
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  },
);

test(
  "client Agent home: voice and task readiness stay separate and memory can be inspected and forgotten",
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
      let documents = [
        {
          id: "user_document",
          scope: "user",
          format: "markdown",
          editable: true,
          revision: "r1",
          content: "- 我偏好中文简洁回答。",
        },
      ];
      const writes = [];
      async function handleMemory(route) {
        const request = route.request();
        if (request.method() === "GET") {
          reads += 1;
          if (!memoryAvailable) {
            return route.fulfill({
              status: 503,
              json: { error: "暂时无法读取记忆，请检查服务后重试。" },
            });
          }
          return route.fulfill({ json: { documents } });
        }
        if (request.method() === "PATCH") {
          writes.push("PATCH /api/memory");
          const body = request.postDataJSON() || {};
          for (const change of body.changes || []) {
            const scope = change.document === "user" ? "user" : "memory";
            let document = documents.find((item) => item.scope === scope);
            if (!document) {
              document = {
                id: `${scope}_document`,
                scope,
                format: "markdown",
                editable: true,
                revision: "r0",
                content: `# ${scope.toUpperCase()}`,
              };
              documents = [...documents, document];
            }
            let content = document.content;
            for (const edit of change.edits || []) {
              content = content.replace(edit.old_text, edit.new_text);
            }
            if (change.append) {
              content = `${content.replace(/\s+$/u, "")}\n${change.append}`;
            }
            const next = {
              ...document,
              revision: `r${writes.length + 1}`,
              content,
            };
            documents = documents.map((item) =>
              item.scope === scope ? next : item,
            );
          }
          return route.fulfill({ json: { changed: 1, documents } });
        }
        return route.fallback();
      }
      await page.route("**/api/health", (route) =>
        route.fulfill({ json: { ok: true, backend, realtimeProviders: [] } }),
      );
      await page.route("**/api/memory?*", handleMemory);
      await page.route("**/api/memory", handleMemory);
      await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
      const home = page.getByRole("region", { name: "聆界双 Agent 工作空间" });
      await home.getByText("点按麦克风开始说话", { exact: true }).waitFor();
      await page.getByRole("button", { name: "说明", exact: true }).click();
      const guide = page.getByRole("dialog", { name: "对话说明" });
      await guide.getByText(/打断可用不等于已验收全双工/).waitFor();
      const voice = guide
        .locator(".agent-experience-line")
        .filter({ has: page.getByText("语音 Agent", { exact: true }) });
      const agent = guide
        .locator(".agent-experience-line")
        .filter({ has: page.getByText("本地 AI Agent", { exact: true }) });
      await voice.getByText(/^(待连接|连接异常)$/).waitFor();
      await agent.getByText(expected, { exact: true }).waitFor();
      assert.equal(reads, 0, "memory is loaded only on demand");
      await guide.getByRole("button", { name: "查看记忆", exact: true }).click();
      await guide
        .getByRole("alert")
        .filter({ hasText: "暂时无法读取记忆" })
        .waitFor();
      memoryAvailable = true;
      await guide.getByRole("button", { name: "刷新记忆", exact: true }).click();
      await guide.getByText("我偏好中文简洁回答。", { exact: true }).waitFor();
      assert.ok(reads >= 2, "opening then refresh should load memory");
      assert.equal(await guide.getByRole("alert").count(), 0);
      await guide.getByRole("button", { name: "修改", exact: true }).click();
      await guide.getByLabel("修改记忆：我偏好中文简洁回答。").fill("改用更短的中文");
      await guide.getByRole("button", { name: "保存", exact: true }).click();
      await guide.getByText("改用更短的中文", { exact: true }).waitFor();
      await guide
        .getByRole("button", { name: "忘记记忆：改用更短的中文", exact: true })
        .click();
      await guide.getByText("暂无已保存的记忆。", { exact: true }).waitFor();
      await guide.getByLabel("新记忆").fill("讨论活动时先说地点");
      await guide.getByRole("button", { name: "记住", exact: true }).click();
      await guide.getByText("讨论活动时先说地点", { exact: true }).waitFor();
      assert.deepEqual(writes, [
        "PATCH /api/memory",
        "PATCH /api/memory",
        "PATCH /api/memory",
      ]);
      assert.ok(reads >= 3);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "对话说明" }).waitFor({ state: "hidden" });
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
      await page.getByRole("button", { name: "说明", exact: true }).click();
      const review = page.getByRole("dialog", { name: "对话说明" });
      await review.getByRole("button", { name: "查看记忆", exact: true }).click();
      await review.getByText("讨论活动时先说地点", { exact: true }).waitFor();
      assert.equal(
        await review.getByText("我偏好中文简洁回答。", { exact: true }).count(),
        0,
      );
      assert.equal(
        await review.getByText("改用更短的中文", { exact: true }).count(),
        0,
      );
      await page.close();
    }
  },
);
