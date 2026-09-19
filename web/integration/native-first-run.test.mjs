import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView, revealStudioHistory } from "./browser-fixture.mjs";
test(
  "client environment: native speech works without credentials and saved keys are not echoed",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 980, height: 720 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      window.nativeCalls = [];
      const environment = {
        platform: "darwin",
        node: "v26",
        runtimeReady: true,
        localSpeech: true,
        ffmpeg: true,
        ffprobe: true,
        services: {},
      };
      window.__TAURI_INTERNALS__ = {
        invoke: async (command, args) => {
          window.nativeCalls.push(command);
          if (command === "client_info") return { client: "tauri" };
          if (command === "environment_status") return environment;
          if (command === "gateway_health") return { reachable: false };
          if (command === "gateway_start") return { ok: true };
          if (command === "configure_services") {
            environment.services.DASHSCOPE_API_KEY = Boolean(
              args.settings.DASHSCOPE_API_KEY,
            );
            return environment;
          }
          if (command === "local_synthesize")
            return [
              ...atob(
                "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=",
              ),
            ].map((x) => x.charCodeAt(0));
          throw new Error("unexpected native command " + command);
        },
      };
    });
    await p.route("**/api/**", (r) =>
      r.fulfill({ status: 503, json: { error: "测试：未启动云端服务" } }),
    );
    await openStudio(p, fixture.url);
    await p.getByRole("button", { name: /系统中文音色/ }).waitFor();
    assert.equal(await p.locator(".voice-studio-tabs").isVisible(), false);
    assert.equal(await p.locator(".app-rail .rail-item.rail-vertical").count(), 8);
    await p
      .getByRole("textbox", { name: "文稿", exact: true })
      .fill("中文本地朗读测试");
    await p.getByRole("button", { name: "生成音频", exact: true }).click();
    await revealStudioHistory(p);
    assert.equal(
      (await p.evaluate(() => window.nativeCalls)).filter(
        (x) => x === "local_synthesize",
      ).length,
      1,
    );
    await p.getByRole("button", { name: "关闭生成记录", exact: true }).click().catch(() => {});
    await p.locator(".app-rail").getByRole("button", { name: "设置", exact: true }).click();
    await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
    assert.equal(await p.locator(".environment-check .available").count(), 3);
    assert.equal(
      await p.getByRole("button", { name: "生成音频", exact: true }).count(),
      0,
    );
    await p.getByPlaceholder("填写 阿里云百炼 API 密钥").fill("test-only");
    await p.getByRole("button", { name: "保存服务配置" }).click();
    await p
      .getByText("配置已保存在本机。正在运行的服务需重启后生效。")
      .waitFor();
    assert.equal(
      await p.getByPlaceholder("已配置，留空保持原密钥").inputValue(),
      "",
    );
    await p.getByRole("button", { name: "首页", exact: true }).click();
    await openStudioView(p, "合成");
    assert.equal(
      await p.getByRole("textbox", { name: "文稿", exact: true }).inputValue(),
      "中文本地朗读测试",
    );
    assert.equal(await p.locator(".studio-history-item").count(), 1);
    await p.reload();
    await openStudioView(p, "合成");
    await p.waitForFunction(() => document.querySelectorAll(".studio-history-item").length === 1);
    assert.equal(await p.locator(".studio-history-item").count(), 1);
    assert.deepEqual(errors, []);
  },
);
