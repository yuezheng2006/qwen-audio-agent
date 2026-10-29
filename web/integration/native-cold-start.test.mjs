import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "client startup: HTTP and network failure recover without losing configuration drafts",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    for (const failure of ["http503", "network"]) {
      const p = await b.newPage({ viewport: { width: 980, height: 800 } });
      let ready = false;
      let healthRequests = 0;
      let failedRequests = 0;
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.exposeFunction("mockNativeHealth", () => ({ reachable: ready }));
      await p.addInitScript(() => {
        window.starts = 0;
        window.__TAURI_INTERNALS__ = {
          invoke: async (command) => {
            if (command === "client_info") return { client: "tauri" };
            if (command === "environment_status")
              return {
                platform: "darwin",
                runtimeReady: true,
                localSpeech: true,
                ffmpeg: true,
                ffprobe: true,
                services: { DASHSCOPE_API_KEY: true },
              };
            if (command === "gateway_health") return window.mockNativeHealth();
            if (command === "gateway_start") {
              window.starts++;
              return { ok: true };
            }
            throw new Error("unexpected " + command);
          },
        };
      });
      await p.route("**/api/**", (r) =>
        r.fulfill({ status: 503, json: { error: "test-only" } }),
      );
      await p.route("**/api/health", (r) => {
        healthRequests++;
        if (!ready) {
          failedRequests++;
          return failure === "network"
            ? r.abort("connectionrefused")
            : r.fulfill({ status: 503, json: { ok: false } });
        }
        return r.fulfill({
          json: {
            ok: true,
            realtimeModel: "cold-start-model",
            realtimeProvider: "dashscope",
            realtimeProviders: [
              {
                key: "dashscope",
                label: "冷启动测试引擎",
                configured: true,
                model: "cold-start-model",
              },
            ],
            backend: {
              kind: "acp",
              status: "ready",
              label: "冷启动测试后台",
              ok: true,
            },
          },
        });
      });
      await openStudio(p, fixture.url);
      await p.locator('.client-header[data-gateway-ready="false"]').waitFor();
      await p.waitForFunction(() => window.starts > 0);
      await p.getByRole("button", { name: "设置", exact: true }).click();
      await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
      await p
        .getByPlaceholder("已配置，留空保持原密钥")
        .fill("mock-unsaved-draft");
      await p.waitForTimeout(1400);
      assert(failedRequests >= 2);
      const initialStarts = await p.evaluate(() => window.starts);
      ready = true;
      await p.locator('.client-header[data-gateway-ready="true"]').waitFor({ timeout: 6000 });
      await p.getByRole("button", { name: "对话", exact: true }).click();
      await p.getByRole("button", { name: "语音设置", exact: true }).click();
      await p.getByRole("dialog", { name: "语音设置" }).getByText("连接", { exact: true }).click();
      await p.getByRole("dialog", { name: "语音设置" }).getByText("cold-start-model", { exact: true }).waitFor();
      await p.keyboard.press("Escape");
      assert.equal(await p.evaluate(() => window.starts), initialStarts);
      assert(healthRequests > failedRequests);
      await p.getByRole("button", { name: "设置", exact: true }).click();
      await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
      await p.getByRole("button", { name: "本地 Agent", exact: true }).click();
      const agent = p
        .locator("section.settings-card")
        .filter({ has: p.getByText("当前连接", { exact: true }) });
      await agent
        .getByText(/冷启动测试后台/)
        .waitFor({ timeout: 6000 });
      assert.equal(await agent.locator(".available").count(), 2);
      assert.equal(await agent.getByRole("alert").count(), 0);
      await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
      assert.equal(
        await p.getByPlaceholder("已配置，留空保持原密钥").inputValue(),
        "mock-unsaved-draft",
      );
      await p.getByRole("button", { name: "首页", exact: true }).click();
      await openStudioView(p, "模型与配置");
      await p
        .locator(".catalogue-status")
        .filter({ hasText: "服务在线" })
        .waitFor();
      await p
        .locator(".catalogue-engine-row")
        .getByText("冷启动测试引擎", { exact: true })
        .waitFor();
      assert.deepEqual(errors, []);
      await p.close();
    }
  },
);
