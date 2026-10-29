import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture } from "./browser-fixture.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

test(
  "conversation workspace: reconnect creates a fresh transport and short narrow layouts keep composer clear",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    let socketCount = 0;
    await page.routeWebSocket("**/*", (socket) => {
      socketCount += 1;
      socket.close();
    });
    await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
    const audio = page.getByRole("region", { name: "语音连接与波形" });
    await audio
      .getByRole("button", { name: "重新连接", exact: true })
      .waitFor();
    const before = socketCount;
    await audio.getByRole("button", { name: "重新连接", exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector(".conversation-audio")?.dataset.phase ===
        "error",
    );
    assert(socketCount > before, "retry must create another connection");
    assert.equal(await page.locator(".stage-orb-wrap").count(), 0);
    assert.equal(await page.getByText("准备好了", { exact: true }).count(), 0);
    const barsBefore = await audio
      .locator("[data-audio-bar]")
      .evaluateAll((bars) => bars.map((bar) => bar.getAttribute("data-level")));
    await page.waitForTimeout(160);
    assert.deepEqual(
      await audio
        .locator("[data-audio-bar]")
        .evaluateAll((bars) => bars.map((bar) => bar.getAttribute("data-level"))),
      barsBefore,
    );
    const input = page.getByRole("textbox", { name: "对话输入", exact: true });
    await input.fill("保留中文输入，窄屏也可以发送。");
    for (const [width, height] of [
      [320, 480],
      [375, 560],
      [414, 640],
      [768, 560],
      [980, 600],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      const boxes = await page.evaluate(() => {
        const rect = (selector) => {
          const e = document.querySelector(selector);
          const r = e.getBoundingClientRect();
          return {
            x: r.x,
            y: r.y,
            right: r.right,
            bottom: r.bottom,
            visible: !!(e.offsetWidth || e.offsetHeight),
          };
        };
        return {
          composer: rect(".multimodal-composer"),
          messages: rect(".messages"),
          inspector: rect(".session-inspector"),
          rail: rect(".app-rail"),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert.equal(boxes.overflow, false, `${width} overflow`);
      assert(
        boxes.messages.bottom <= boxes.composer.y + 1,
        `${width} composer overlaps transcript`,
      );
      assert(
        boxes.composer.bottom <= height,
        `${width} composer outside viewport`,
      );
      if (width <= 860)
        assert(
          boxes.composer.bottom <= boxes.rail.y,
          `${width} composer under rail`,
        );
      if (boxes.inspector.visible)
        assert(
          boxes.composer.right <= boxes.inspector.x,
          `${width} composer overlaps session info`,
        );
      await page.locator(".messages").evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      assert.equal(await input.inputValue(), "保留中文输入，窄屏也可以发送。");
      if (process.env.LINGORA_BROWSER_ARTIFACTS) {
        await mkdir(process.env.LINGORA_BROWSER_ARTIFACTS, { recursive: true });
        await page.screenshot({
          path: join(
            process.env.LINGORA_BROWSER_ARTIFACTS,
            `conversation-${width}x${height}.png`,
          ),
        });
      }
    }
  },
);

test(
  "conversation audio panel: all connection states render consistently and only measured audio changes waveform",
  { timeout: 90000 },
  async (t) => {
    const { browser, url } = await browserFixture(t);
    const page = await browser.newPage();

    await page.route("**/audio-panel-harness", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<div class="app conversation-workspace"><div id="root"></div></div><script type="module" src="/audio-panel-harness.js"></script>',
      }),
    );
    await page.route("**/audio-panel-harness.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `
    import '/src/conversation-workspace.css';
    import '/src/audio-ui/audio-ui.css';
    import React from '/node_modules/.vite/deps/react.js';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
    const { createRoot } = ReactDOM;
    import RefreshRuntime from '/@react-refresh';
    RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type;
    window.__vite_plugin_react_preamble_installed__ = true;
    const { default: Panel } = await import('/src/ConversationAudioPanel.jsx');
    import { conversationStatus } from '/src/conversation-status.js';
    const root = createRoot(document.getElementById('root'));
    window.draw = options => root.render(React.createElement(Panel, { status: conversationStatus(options), microphoneReady: !!options.inputReady, microphoneEnabled: !!options.enabled, outputActive: options.outputActive ?? options.voiceState === 'speaking', outputMuted: !!options.outputMuted, readSamples: channel => new Float32Array(256).fill(window.sampleChannels?.[channel] ?? window.sampleLevel ?? 0), onStopPlayback: () => window.stopActions=(window.stopActions||0)+1, onAction: () => window.actionCount = (window.actionCount || 0) + 1 }));
    window.draw({ connectionState: 'hidden' });
  `,
      }),
    );
    // Warm Vite's dependency optimizer using the actual application first.
    await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
    await page.goto(`${url}/audio-panel-harness`);
    await page.waitForFunction(() => typeof window.draw === "function");
    for (const [options, phase] of [
      [{ connectionState: "hidden" }, "idle"],
      [{ connectionState: "connecting" }, "connecting"],
      [{ connectionState: "unavailable" }, "error"],
      [{ connectionState: "connected", enabled: true }, "listening"],
      [
        { connectionState: "connected", enabled: true, inputReady: true },
        "listening",
      ],
      [{ connectionState: "connected", voiceState: "speaking", outputActive: true }, "speaking"],
      [
        { connectionState: "connected", voiceState: "processing" },
        "thinking",
      ],
      [{ connectionState: "connected", ownership: "busy" }, "occupied"],
    ]) {
      await page.evaluate((options) => window.draw(options), options);
      await page.waitForFunction(
        (phase) =>
          document.querySelector(".conversation-audio")?.dataset.phase ===
          phase,
        phase,
      );
      assert.equal(
        await page.getByRole("button", { name: "开启麦克风", exact: true }).count(),
        0,
      );
      assert.equal(
        await page.getByRole("button", { name: "关闭麦克风", exact: true }).count(),
        0,
      );
      if (phase === "listening" || phase === "speaking") {
        await page.evaluate(() => {
          window.sampleLevel = 0.2;
        });
        await page.waitForFunction(
          () => [...document.querySelectorAll('[data-active=true] [data-audio-bar]')].some(bar => Number(bar.getAttribute('data-level')) > 20),
        );
        await page.evaluate(() => {
          window.sampleLevel = 0;
        });
        await page.waitForFunction(
          () => document.querySelector("[data-audio-bar]").getAttribute("data-level") === "14",
        );
      } else {
        await page.evaluate(() => {
          window.sampleLevel = 0.8;
        });
        await page.waitForTimeout(80);
        assert.equal(
          await page.locator("[data-audio-bar]").first().getAttribute("data-level"),
          "14",
        );
        await page.evaluate(() => {
          window.sampleLevel = 0;
        });
      }
    }
    await page.evaluate(() => { window.sampleChannels={input:.2,output:.65};window.draw({connectionState:'connected',enabled:true,inputReady:true,voiceState:'speaking',outputActive:true}) });
    await page.waitForFunction(()=>document.querySelectorAll('[data-active=true][data-channel]').length===2);
    await page.waitForFunction(()=>Number(document.querySelector('[data-channel=output] [data-audio-bar]').getAttribute('data-level'))>Number(document.querySelector('[data-channel=input] [data-audio-bar]').getAttribute('data-level')));
    await page.getByRole('button',{name:'停止播报',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.stopActions),1);
    await mkdir('/tmp/lingora-duplex-qa',{recursive:true});
    for(const width of [320,1280]) {await page.setViewportSize({width,height:800});await page.locator('.conversation-audio').screenshot({path:`/tmp/lingora-duplex-qa/simultaneous-${width}.png`});assert.equal(await page.locator('.conversation-audio').evaluate(el=>el.scrollWidth<=el.clientWidth),true);}
    assert.notEqual(await page.locator('[data-channel=input]').evaluate(el=>getComputedStyle(el).color),await page.locator('[data-channel=output]').evaluate(el=>getComputedStyle(el).color));
    await page.evaluate(()=>window.draw({connectionState:'connected',enabled:true,inputReady:true,voiceState:'speaking',outputActive:true,outputMuted:true}));
    await page.waitForFunction(()=>document.querySelector('[data-channel=output]').dataset.active==='false');
    assert.equal(await page.locator('[data-channel=input]').getAttribute('data-active'),'true');
    assert.equal(await page.locator('[data-channel=output] [data-audio-bar]').first().getAttribute('data-level'),'14');
  },
);

test('conversation workspace: occupied admission remains explicit and does not automatically retry', { timeout: 90000 }, async t => {
  const { browser, url } = await browserFixture(t)
  const page = await browser.newPage()
  let attempts = 0
  const hellos = []
  await page.routeWebSocket('**/*', socket => {
    attempts += 1
    socket.onMessage(data => {
      const payload = JSON.parse(typeof data === 'string' ? data : data.toString())
      hellos.push(payload)
      socket.send(JSON.stringify({ type: 'error', message: 'Gateway 已由另一个 Client 使用', error: { code: 'client_occupied', message: 'Gateway already has an active Client connection' } }))
      socket.close({ code: 1008, reason: 'client_occupied' })
    })
  })
  await page.goto(url);await page.getByRole("button", { name: "对话", exact: true }).click();
  const panel = page.getByRole('region', { name: '语音连接与波形' })
  await panel.getByRole('status').filter({ hasText: '语音被占用' }).waitFor()
  const dock = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.conversation-call-dock .conversation-call-btn')]
    const boxes = buttons.map(button => button.getBoundingClientRect())
    return {
      count: buttons.length,
      tops: boxes.map(box => Math.round(box.top)),
      heights: boxes.map(box => Math.round(box.height)),
      glow: Boolean(document.querySelector('.voice-glow')),
    }
  })
  assert.equal(dock.count, 3, JSON.stringify(dock))
  assert.ok(Math.max(...dock.tops) - Math.min(...dock.tops) < 2, JSON.stringify(dock))
  assert.ok(dock.heights.every(height => height === 44), JSON.stringify(dock))
  assert.equal(dock.glow, true)
  const before = attempts
  await page.waitForTimeout(700)
  assert.equal(attempts, before)
  assert.equal(await panel.getByText('实时语音连接中断，正在重连', { exact: true }).count(), 0)
  assert.notEqual(hellos[0]?.connection?.takeover, true)
  await page.getByRole('button', { name: '说明', exact: true }).click();
  await page.getByRole('dialog', { name: '对话说明' }).getByText('其他入口占用', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: '对话说明' }).waitFor({ state: 'hidden' })
  await panel.getByRole('button', { name: '抢占语音', exact: true }).click()
  await panel.getByRole('status').filter({ hasText: '语音被占用' }).waitFor()
  assert.equal(attempts, before + 1)
  assert.equal(hellos.at(-1)?.connection?.takeover, true)
})
