import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "studio design: approval gates workbench use and shares the created voice with library",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    let profile = null;
    let created;
    let narrated;
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/api/voice/capabilities", (r) =>
      r.fulfill({
        json: {
          providers: [
            {
              id: "dashscope",
              can_design: true,
              design_configured: true,
              design_model: "cosyvoice-v3.5-plus",
            },
          ],
        },
      }),
    );
    await p.route("**/api/voice/profiles", (r) =>
      r.fulfill({ json: { profiles: profile ? [profile] : [] } }),
    );
    await p.route("**/api/voice/design", (r) => {
      created = r.request().postDataJSON();
      profile = {
        id: "design-voice",
        label: "测试设计声音",
        source: "design",
        provider: "dashscope",
        targetModel: "cosyvoice-v3.5-plus",
        status: "draft",
        remote_voice_id: "cosyvoice-design-remote",
      };
      return r.fulfill({ json: { status: "ok", profile } });
    });
    await p.route("**/api/voice/design/design-voice/status", (r) => {
      profile = { ...profile, status: "ready" };
      return r.fulfill({ json: { status: "ok", profile } });
    });
    await p.route("**/api/voice/narrate", (r) => {
      narrated = r.request().postDataJSON();
      return r.fulfill({
        json: {
          audio_base64:
            "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=",
        },
      });
    });
    await openStudio(p, fixture.url);
    await openStudioView(p, "声音设计");
    assert.equal(await p.getByLabel('试听文稿（15–200字）', { exact: true }).isVisible(), false);
    await p.getByText('试听文稿与参数', { exact: true }).click();
    await p.getByLabel('试听文稿（15–200字）', { exact: true }).waitFor({ state: 'visible' });
    await p.getByText('试听文稿与参数', { exact: true }).click();
    for (const width of [320, 375, 414, 768]) {
      await p.setViewportSize({ width, height: 640 });
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }

    await p.getByLabel("音色名称", { exact: true }).fill("测试设计声音");
    await p
      .getByLabel("声音描述", { exact: true })
      .fill("温暖沉稳的中文女声，吐字清晰，讲述故事。");
    await p
      .getByRole("button", { name: "生成并保存音色", exact: true })
      .click();
    await p.getByText(/已保存到声音库，等待审核/).waitFor();
    assert.equal(created.provider, "dashscope");
    const use = p.getByRole("button", { name: /在工作(室|台)使用|用于合成/ });
    assert(await use.isDisabled());
    await p.getByRole("button", { name: "检查音色状态" }).click();
    await p.getByRole("status").filter({ hasText: "审核通过，可用于合成" }).waitFor();
    assert(await use.isEnabled());
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await use.click();
    assert.equal(await p.locator("#studio-panel-launchpad:not([hidden])").count(), 1);
    await p
      .getByRole("textbox", { name: "文稿", exact: true })
      .fill("这里用刚刚设计的音色生成文稿。");
    await p.getByRole("button", { name: "生成音频", exact: true }).click();
    await p.locator(".studio-history-item").waitFor({ state: "attached" });
    if (!(await p.locator(".studio-workbench .studio-history-panel").evaluate(element => element.open))) await p.locator(".studio-workbench .studio-history-panel > summary").click();
    await p.locator(".studio-history-item").waitFor();
    assert.equal(narrated.profile_id, "design-voice");
    assert.equal(narrated.voice, "cosyvoice-design-remote");
    await openStudioView(p, "声音库");
    await p
      .locator("#studio-panel-gallery")
      .getByText("测试设计声音", { exact: true })
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
  },
);
