import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium, webkit } from "playwright";
import { fileURLToPath } from "node:url";

// No gateway proxy: unmatched requests can never reach the user's running service.
export async function browserFixture(t, { firstRun = false } = {}) {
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
    // Existing feature tests start after first-run setup. Onboarding tests
    // explicitly remove this marker to exercise the real first-run path.
    if (!firstRun) await page.addInitScript(() => localStorage.setItem('lingora.onboarding.v1', JSON.stringify({ version: 1, status: 'completed' })));
    if (process.env.LINGORA_QA_ALL_SURFACES === '1') {
      await page.addInitScript(() => localStorage.setItem('lingora.surface.plugins', JSON.stringify({ transcribe: true, translate: true, singing: true })));
    }
    if (process.env.LINGORA_QA_TIMEOUT_MS) page.setDefaultTimeout(Number(process.env.LINGORA_QA_TIMEOUT_MS));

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
  播客: "播客",
  合成: "播客",
  声音库: "声音库",
  声音设计: "声音设计",
  声音克隆: "声音克隆",
  故事: "播客",
  有声读物: "播客",
  转录与字幕: "转录",
  转录: "转录",
  音频转录: "转录",
  实时翻译: "翻译",
  翻译: "翻译",
  歌曲创作: "歌曲",
  视频配音: "转录",
  模型与配置: "模型与配置",
};

const STUDIO_PANEL = {
  首页: "studio-panel-overview",
  播客: "studio-panel-podcast",
  合成: "studio-panel-podcast",
  声音库: "studio-panel-gallery",
  声音设计: "studio-panel-design",
  声音克隆: "studio-panel-clone",
  故事: "studio-panel-podcast",
  有声读物: "studio-panel-podcast",
  转录与字幕: "studio-panel-transcribe",
  转录: "studio-panel-transcribe",
  音频转录: "studio-panel-transcribe",
  实时翻译: "studio-panel-translate",
  翻译: "studio-panel-translate",
  歌曲创作: "studio-panel-singing",
  视频配音: "studio-panel-transcribe",
  模型与配置: "studio-panel-catalogue",
};

const STUDIO_TAB = {
  首页: "studio-tab-overview",
  播客: "studio-tab-podcast",
  合成: "studio-tab-podcast",
  声音库: "studio-tab-gallery",
  声音设计: "studio-tab-design",
  声音克隆: "studio-tab-clone",
  故事: "studio-tab-podcast",
  有声读物: "studio-tab-podcast",
  转录与字幕: "studio-tab-transcribe",
  转录: "studio-tab-transcribe",
  音频转录: "studio-tab-transcribe",
  实时翻译: "studio-tab-translate",
  翻译: "studio-tab-translate",
  歌曲创作: "studio-tab-singing",
  视频配音: "studio-tab-transcribe",
  模型与配置: "studio-tab-catalogue",
};

const PODCAST_FORM = {
  合成: { label: "单人", locator: page => page.getByRole("textbox", { name: "文稿", exact: true }) },
  故事: { label: "播客", locator: page => page.getByLabel("话题") },
  有声读物: { label: "有声书", locator: page => page.getByRole("tablist", { name: "有声读物功能" }) },
};

const MEDIA_FORM = {
  音频转录: { label: "字幕", locator: page => page.getByLabel("选择转录媒体") },
  转录与字幕: { label: "字幕", locator: page => page.getByLabel("选择转录媒体") },
  转录: { label: "字幕", locator: page => page.getByLabel("选择转录媒体") },
  视频配音: { label: "配音", locator: page => page.getByLabel("选择配音媒体") },
};

async function dismissStudioHistory(page) {
  const close = page.getByRole("button", { name: "关闭生成记录", exact: true });
  if (await close.isVisible().catch(() => false)) await close.click();
}

async function selectPodcastForm(page, name) {
  const form = PODCAST_FORM[name];
  if (!form) return;
  await dismissStudioHistory(page);
  const group = page.locator(".podcast-form-toggle");
  await group.waitFor({ state: "visible" });
  const chip = group.locator(".ui-toggle-item").filter({ hasText: new RegExp(`^${form.label}$`) });
  await chip.waitFor();
  if ((await chip.getAttribute("data-state")) !== "on") await chip.evaluate(el => el.click());
  await form.locator(page).waitFor();
}

async function selectMediaForm(page, name) {
  const form = MEDIA_FORM[name];
  if (!form) return;
  const group = page.locator(".media-form-toggle");
  await group.waitFor({ state: "visible" });
  const chip = group.locator(".ui-toggle-item").filter({ hasText: new RegExp(`^${form.label}$`) });
  await chip.waitFor();
  if ((await chip.getAttribute("data-state")) !== "on") await chip.evaluate(el => el.click());
  await form.locator(page).waitFor();
}

/** App rail on desktop; in-page studio tabs only when the labeled rail hides verticals. */
export async function openStudioView(page, name) {
  const panel = STUDIO_PANEL[name];
  const railLabel = STUDIO_RAIL_LABEL[name];
  if (railLabel) {
    const rail = page.locator(".app-rail").getByRole("button", { name: railLabel, exact: true });
    if (await rail.isVisible()) {
      await rail.click();
      if (panel) await page.locator(`#${panel}:not([hidden])`).waitFor();
      await selectPodcastForm(page, name);
      await selectMediaForm(page, name);
      return;
    }
  }
  const tab = STUDIO_TAB[name]
    ? page.locator(`#${STUDIO_TAB[name]}`)
    : page.getByRole("tab", { name, exact: true }).first();
  if (await tab.isVisible()) await tab.click();
  else await tab.evaluate((element) => element.click());
  if (panel) await page.locator(`#${panel}:not([hidden])`).waitFor();
  await selectPodcastForm(page, name);
  await selectMediaForm(page, name);
}

export async function openStudio(page, url) {
  await page.goto(url);
  await openStudioView(page, "合成");
}

/** Demo chrome lives on 设置 → 检查, not the homepage. */
export async function openDemoLibrary(page) {
  const visible = page.getByRole("button", { name: "样本与演示", exact: true });
  if (await visible.first().isVisible().catch(() => false)) {
    await visible.first().click();
    return;
  }
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "检查", exact: true }).click();
  await page.getByRole("button", { name: "样本与演示", exact: true }).click();
}

export function visibleHistoryRoot(page) {
  return page.locator(".studio-history-dialog, .podcast-stage > :not([hidden]) .studio-history-panel");
}

export function visibleStudioHistory(page) {
  return visibleHistoryRoot(page).locator(".studio-history-item");
}

/** History is a docked collapsible on wide screens and a right-side drawer below that. */
export async function revealStudioHistory(page) {
  await page.locator(".studio-history-item").first().waitFor({ state: "attached" });
  const item = visibleStudioHistory(page).first();
  if (await item.isVisible()) return;
  const trigger = page.locator(".podcast-stage > :not([hidden]) .studio-history-heading, .podcast-stage > :not([hidden]) .studio-history-trigger").first();
  await trigger.click();
  await item.waitFor({ state: "visible" });
}
