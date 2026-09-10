import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "model catalogue: intersect scenarios and categories, group variants, expose limitations",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await openStudio(p, fixture.url);
    await openStudioView(p, "模型与配置");
    const category = p.getByRole("group", { name: "模型类别" });
    const scenario = p.getByLabel("按场景选型");
    const search = p.getByLabel("搜索模型、方言或部署变体");
    await scenario.selectOption("dialect-asr");
    await search.fill("四川");
    assert.equal(await p.locator(".catalogue-model-card").count(), 3);
    await p.locator(".catalogue-model-details summary").first().click();
    await p.getByText("选型依据与限制", { exact: true }).first().waitFor();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await category
      .getByRole("button", { name: "语音合成 TTS", exact: true })
      .click();
    await p.getByRole("button", { name: "清除筛选", exact: true }).click();
    assert.equal(await scenario.inputValue(), "all");
    assert.equal(await search.inputValue(), "");
    await search.fill("iOS ANE");
    assert.equal(await p.locator(".catalogue-model-card").count(), 1);
    await p.locator(".catalogue-model-details summary").click();
    await p.getByText("0.104B 解码器 / 0.324B 总计", { exact: true }).waitFor();
    await search.fill("Audio8-TTS-0.1B");
    await p.getByText("职责：文字转语音", { exact: true }).waitFor();
    await search.fill("Breeze");
    await p.locator(".catalogue-model-details summary").click();
    await p
      .getByText(
        "官方：普通推理约 7.7GiB，建议 12GB GPU；快路径约 14.4GiB，建议 24GB GPU",
        { exact: true },
      )
      .waitFor();
    await p.setViewportSize({ width: 980, height: 800 });
    await search.fill("GPA-v1.5");
    await category
      .getByRole("button", { name: "统一音频", exact: true })
      .click();
    assert.equal(await p.locator(".catalogue-model-card").count(), 1);
    await p.locator(".catalogue-model-details summary").click();
    await p.getByText("参数口径待确认", { exact: true }).waitFor();
    await p.getByRole("button", { name: "全局设置：本地 Agent 与服务配置 →", exact: true }).click();
    await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
    await p
      .getByRole("button", { name: "本机与服务配置 ↓", exact: true })
      .click();
    const box = await p.locator(".environment-runtime").boundingBox();
    assert(box.y >= 0 && box.y < 300);
    assert.equal(errors.length, 0);
  },
);
