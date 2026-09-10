import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "client layout: eleven tabs fit six widths and retain workbench and story state",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);

    const browser = fixture.browser;
    const page = await browser.newPage({
      viewport: { width: 980, height: 720 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const profiles = [
      {
        id: "audit-voice",
        label: "走查音色",
        provider: "dashscope",
        status: "confirmed",
        remote_voice_id: "audit-remote",
      },
    ];
    await page.route("**/api/voice/profiles", (r) =>
      r.fulfill({
        json: {
          profiles,
          active: { voice: "audit-remote", provider: "dashscope" },
        },
      }),
    );
    await page.route("**/api/voice/narrate", (r) =>
      r.fulfill({
        json: {
          audio_base64:
            "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=",
        },
      }),
    );
    await openStudio(page, fixture.url);
    await page
      .getByRole("textbox", { name: "文稿", exact: true })
      .fill("这是需要保留的中文文稿。");
    await openStudioView(page, "故事");
    const speaker = page.getByRole("textbox", { name: "第 1 段角色" });
    await speaker.fill("");
    await speaker.pressSequentially("旁白角色");
    assert.equal(await speaker.inputValue(), "旁白角色");
    assert(await speaker.evaluate((e) => document.activeElement === e));
    await page.getByRole("button", { name: "添加段落" }).click();
    assert.equal(await page.locator(".story-segment").count(), 3);
    await openStudioView(page, "合成");
    assert.equal(
      await page
        .getByRole("textbox", { name: "文稿", exact: true })
        .inputValue(),
      "这是需要保留的中文文稿。",
    );
    await page.getByRole("button", { name: "生成音频", exact: true }).click();
    await page.locator(".studio-history-item").waitFor({ state: "attached" });
    const history = page.locator(".studio-workbench .studio-history-panel");
    if (!(await history.evaluate(element => element.open))) await history.locator("summary").click();
    await page.locator(".studio-history-item").waitFor();
    await page.getByRole("button", { name: "收藏", exact: true }).click();
    await page.getByRole("button", { name: "已收藏", exact: true }).click();
    assert.equal(await page.locator(".studio-history-item").count(), 1);
    await openStudioView(page, "声音库");
    await openStudioView(page, "合成");
    assert.equal(await page.locator(".studio-history-item").count(), 1);
    await page
      .locator("#studio-panel-launchpad input[type=file]")
      .setInputFiles({
        name: "文稿.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("导入的中文文稿"),
      });
    await page.waitForFunction(
      () =>
        document.querySelector(".studio-script-editor").value ===
        "导入的中文文稿",
    );
    await openStudioView(page, "故事");
    assert.equal(await speaker.inputValue(), "旁白角色");
    await openStudioView(page, "声音库");
    assert.equal(await page.locator("#studio-panel-gallery:not([hidden])").count(), 1);
    for (const width of [320, 390, 640, 768, 980, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      assert.equal(
        await page.locator(".voice-studio-tabs").isVisible(),
        width <= 860,
        `${width}: studio module tabs must not clone the labeled app rail`,
      );
      for (const tab of [
        "首页",
        "合成",
        "声音库",
        "声音设计",
        "声音克隆",
        "故事",
        "有声读物",
        "转录与字幕",
        "歌曲创作",
        "视频配音",
        "模型与配置",
      ]) {
        await openStudioView(page, tab);
        await page.waitForTimeout(80);
        const overflow = await page.evaluate(() =>
          [...document.querySelectorAll("[role=tabpanel]:not([hidden]) *")]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width && r.right > innerWidth + 1;
            })
            .map((e) => e.className),
        );
        assert.deepEqual(overflow, [], `${width} ${tab}: ${overflow}`);
      }
    }
    assert.deepEqual(errors, []);
  },
);
