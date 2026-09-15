import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, webkit } from "playwright";
import { fileURLToPath } from "node:url";

// No gateway proxy: unmatched requests can never reach the user's running service.
export async function browserFixture(t) {
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("../", import.meta.url)),
    plugins: [react()],
    server: { host: "127.0.0.1", port: 0, strictPort: false, proxy: {} },
    logLevel: "error",
  });
  let browser;
  t.after(async () => {
    try { await browser?.close(); } finally { await server.close(); }
  });
  await server.listen();
  const address = server.httpServer.address();
  const url = `http://127.0.0.1:${address.port}`;
  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  const channel =
    process.env.PLAYWRIGHT_CHANNEL ||
    (process.platform === "darwin" ? "chrome" : undefined);
  const browserType = process.env.LINGORA_TEST_BROWSER === 'webkit' ? webkit : chromium;
  browser = await browserType.launch({
    headless: true,
    ...(browserType === chromium ? (executablePath ? { executablePath } : channel ? { channel } : {}) : {}),
  });
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (options) => {
    const page = await newPage(options);
    await page.route("**/*", (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== url) return route.abort("blockedbyclient");
      if (requestUrl.pathname.startsWith("/api/")) {
        if (requestUrl.pathname === "/api/health")
          return route.fulfill({
            json: {
              ok: true,
              backend: {
                kind: "acp",
                status: "ready",
                label: "隔离测试 Agent",
                ok: true,
              },
              realtimeProviders: [],
            },
          });
        if (requestUrl.pathname === "/api/voice/profiles")
          return route.fulfill({ json: { profiles: [], active: {} } });
        if (requestUrl.pathname === "/api/voice/capabilities")
          return route.fulfill({ json: { providers: [] } });
        return route.fulfill({
          status: 503,
          json: { error: "未设置的隔离测试接口" },
        });
      }
      return route.continue();
    });
    await page.routeWebSocket("**/*", (socket) => socket.close());
    return page;
  };
  return { browser, url };
}

const STUDIO_RAIL_LABEL = {
  首页: "首页",
  合成: "合成",
  声音库: "声音库",
  声音设计: "声音设计",
  声音克隆: "声音克隆",
  故事: "故事",
  有声读物: "有声读物",
  转录与字幕: "转录",
  音频转录: "转录",
  歌曲创作: "歌曲",
  视频配音: "视频配音",
};

const STUDIO_PANEL = {
  首页: "studio-panel-overview",
  合成: "studio-panel-launchpad",
  声音库: "studio-panel-gallery",
  声音设计: "studio-panel-design",
  声音克隆: "studio-panel-clone",
  故事: "studio-panel-stories",
  有声读物: "studio-panel-reading",
  转录与字幕: "studio-panel-transcribe",
  音频转录: "studio-panel-transcribe",
  歌曲创作: "studio-panel-singing",
  视频配音: "studio-panel-dub",
  模型与配置: "studio-panel-catalogue",
};

const STUDIO_TAB = {
  首页: "studio-tab-overview",
  合成: "studio-tab-launchpad",
  声音库: "studio-tab-gallery",
  声音设计: "studio-tab-design",
  声音克隆: "studio-tab-clone",
  故事: "studio-tab-stories",
  有声读物: "studio-tab-reading",
  转录与字幕: "studio-tab-transcribe",
  音频转录: "studio-tab-transcribe",
  歌曲创作: "studio-tab-singing",
  视频配音: "studio-tab-dub",
  模型与配置: "studio-tab-catalogue",
};

/** App rail on desktop; in-page studio tabs only when the labeled rail hides verticals. */
export async function openStudioView(page, name) {
  const panel = STUDIO_PANEL[name];
  const railLabel = STUDIO_RAIL_LABEL[name];
  if (railLabel) {
    const rail = page.locator(".app-rail").getByRole("button", { name: railLabel, exact: true });
    if (await rail.isVisible()) {
      await rail.click();
      if (panel) await page.locator(`#${panel}:not([hidden])`).waitFor();
      return;
    }
  }
  const tab = STUDIO_TAB[name]
    ? page.locator(`#${STUDIO_TAB[name]}`)
    : page.getByRole("tab", { name, exact: true }).first();
  if (await tab.isVisible()) await tab.click();
  else await tab.evaluate((element) => element.click());
  if (panel) await page.locator(`#${panel}:not([hidden])`).waitFor();
}

export async function openStudio(page, url) {
  await page.goto(url);
  await openStudioView(page, "合成");
}

/** History is a docked collapsible on wide screens and a portaled dialog on tablet. */
export async function revealStudioHistory(page) {
  const item = page.locator(".studio-history-item").first();
  await item.waitFor({ state: "attached" });
  if (await item.isVisible()) return;
  await page.locator(".studio-workbench .studio-history-heading").first().click();
  await item.waitFor({ state: "visible" });
}
