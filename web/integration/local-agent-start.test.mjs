import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio } from "./browser-fixture.mjs";

test(
  "client environment: native Agent startup failures allow retry and refresh health",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    for (const failure of ["false", "throw"]) {
      const p = await b.newPage({ viewport: { width: 640, height: 800 } });
      let started = false;
      let healthAfterStart = 0;
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.exposeFunction("gatewayDidStart", () => {
        started = true;
      });
      await p.addInitScript(
        ({ failure }) => {
          window.gatewayStartCalls = 0;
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
                  services: {},
                };
              if (command === "gateway_health") return { reachable: false };
              if (command === "gateway_start") {
                window.gatewayStartCalls++;
                await new Promise((resolve) => setTimeout(resolve, 120));
                if (window.gatewayStartCalls === 1) {
                  if (failure === "throw") throw new Error("模拟启动进程失败");
                  return { ok: false };
                }
                await window.gatewayDidStart();
                return { ok: true };
              }
              throw new Error("unexpected " + command);
            },
          };
        },
        { failure },
      );
      await p.route("**/api/**", (r) =>
        r.fulfill({ status: 503, json: { error: "本测试不访问实际服务" } }),
      );
      await p.route("**/api/health", (r) => {
        if (started) {
          healthAfterStart++;
          return r.fulfill({
            json: {
              ok: true,
              backend: { kind: "acp", label: "测试后台", ok: true },
              frontendMcp: { initialized: true, tools: 3 },
            },
          });
        }
        return r.fulfill({ status: 503, json: { ok: false } });
      });
      await openStudio(p, fixture.url);
      await p.getByRole("button", { name: "设置", exact: true }).click();
      await p.getByRole("button", { name: "账号与密钥", exact: true }).click();
      const panel = p
        .locator("section.catalogue-panel")
        .filter({ has: p.getByText("本地 Agent 连接", { exact: true }) });
      const start = panel.getByRole("button", {
        name: "启动本机服务",
        exact: true,
      });
      await start.waitFor();
      assert(await start.isEnabled());
      await start.click();
      await panel
        .getByRole("button", { name: "正在连接…", exact: true })
        .waitFor();
      assert(
        await panel
          .getByRole("button", { name: "正在连接…", exact: true })
          .isDisabled(),
      );
      await panel
        .getByRole("alert")
        .filter({
          hasText:
            failure === "throw" ? "模拟启动进程失败" : "本机服务未能启动",
        })
        .waitFor();
      assert(await start.isEnabled());
      assert.equal(await p.evaluate(() => window.gatewayStartCalls), 1);
      assert.equal(healthAfterStart, 0);
      await start.click();
      await panel.getByText("测试后台", { exact: true }).waitFor();
      assert.equal(await p.evaluate(() => window.gatewayStartCalls), 2);
      assert(healthAfterStart >= 1, "successful start must re-read health");
      assert.equal(await start.count(), 0);
      assert.equal(await panel.getByRole("alert").count(), 0);
      assert.equal(await panel.locator(".available").count(), 2);
      await panel.getByText("3 个已登记", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
      await p.close();
    }
  },
);
