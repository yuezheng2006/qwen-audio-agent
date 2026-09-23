import test from "node:test";
import assert from "node:assert/strict";
import { browserFixture, openStudio, openStudioView } from "./browser-fixture.mjs";

test(
  "studio reading: import, chapter playback, completion and late-response cancellation",
  { timeout: 90000 },
  async (t) => {
    const fixture = await browserFixture(t);
    const b = fixture.browser;
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let imports = [];
    let writes = [];
    let books = [];
    await p.addInitScript(() => {
      HTMLMediaElement.prototype.play = async function () {
        window.readingPlayCount = (window.readingPlayCount || 0) + 1;
      };
    });
    await p.route("**/api/content/books", (r) =>
      r.fulfill({ json: { books, cursors: [] } }),
    );
    await p.route("**/api/content/import", (r) => {
      imports.push(r.request().postDataJSON());
      books = [
        {
          slug: "book-1",
          title: "中文整书测试",
          chapterCount: 1,
          chapters: [
            {
              id: "chapter-1",
              title: "第一章 狭窄屏幕下的中文长章节标题",
              relativePath: "book-1/chapter.md",
            },
          ],
        },
      ];
      return r.fulfill({ json: { ok: true } });
    });
    await p.route("**/api/content/speak", (r) =>
      r.fulfill({
        contentType: "audio/wav",
        body: Buffer.from(
          "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=",
          "base64",
        ),
      }),
    );
    await p.route("**/api/content/progress", (r) => {
      writes.push(r.request().postDataJSON());
      return r.fulfill({ json: { ok: true } });
    });
    await p.route("**/api/content/chapter/**", (r) =>
      r.fulfill({ json: { id: "chapter-1", title: "第一章", text: "中文长文草稿", audio: { ready: false } } }),
    );
    await openStudio(p, fixture.url);
    await openStudioView(p, "有声读物");
    await p.getByRole("button", { name: "导入第一本书", exact: true }).waitFor();
    const inner = p.getByRole("tablist", { name: "有声读物功能" });
    await inner.getByRole("tab", { name: "导入", exact: true }).click();
    assert.equal(await p.getByRole("button", { name: "导入链接", exact: true }).isVisible(), false);
    await p.getByLabel("粘贴长文").fill("中文长文草稿");
    await openStudioView(p, "合成");
    await openStudioView(p, "有声读物");
    assert.equal(await p.getByLabel("粘贴长文").inputValue(), "中文长文草稿");
    await p.getByLabel("导入书籍文件").setInputFiles({
      name: "wrong.exe",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("no"),
    });
    await p.getByText("请选择 Markdown、TXT、PDF、DOCX 或 EPUB 文件。").waitFor();
    assert.equal(imports.length, 0);
    await p.getByRole("button", { name: "导入粘贴", exact: true }).click();
    await p.getByText("中文整书测试", { exact: true }).waitFor();
    assert.equal(imports[0].markdown, "中文长文草稿");
    await p.getByRole("button", { name: "打开", exact: true }).click();
    await p.getByRole("button", { name: "朗读", exact: true }).click();
    await p.waitForFunction(() => window.readingPlayCount === 1);
    assert.equal(writes.length, 0, "must not complete on playback start");
    await p.locator(".reading-content audio").dispatchEvent("ended");
    await p.waitForTimeout(100);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].bookSlug, "book-1");
    assert.equal(writes[0].index, 1);
    for (const width of [320, 375, 414, 768, 980]) {
      await p.setViewportSize({ width, height: 844 });
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await inner.getByRole("tab", { name: "导入", exact: true }).click();
    await p.getByLabel("导入书籍文件").setInputFiles({
      name: "中文书籍.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("文件里的中文长文"),
    });
    await p.getByText("中文整书测试", { exact: true }).waitFor();
    assert.equal(imports.length, 2);
    assert.equal(imports[1].markdown, "文件里的中文长文");
    let lateStarted = false;
    await p.route("**/api/content/speak", async (r) => {
      lateStarted = true;
      await new Promise((resolve) => setTimeout(resolve, 250));
      await r.fulfill({
        contentType: "audio/wav",
        body: Buffer.from(
          "UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=",
          "base64",
        ),
      });
    });
    const before = await p.evaluate(() => window.readingPlayCount);
    await p.getByRole("button", { name: "朗读", exact: true }).click();
    await openStudioView(p, "合成");
    await p.waitForTimeout(400);
    assert(lateStarted);
    assert.equal(
      await p.evaluate(() => window.readingPlayCount),
      before,
      "late response cannot play after leaving reading",
    );
    assert.deepEqual(errors, []);
  },
);

test('studio reading: native playback selects Web Audio and stops without completing the chapter', { timeout: 90000 }, async t => {
  const fixture = await browserFixture(t)
  const p = await fixture.browser.newPage()
  let writes = 0
  await p.route('**/api/content/books', r => r.fulfill({ json: { books: [{ slug: 'native-book', title: '原生阅读测试', chapterCount: 1, chapters: [{ id: 'native-chapter', title: '第一章', relativePath: 'native-book/a.md' }] }], cursors: [] } }))
  const wav = Buffer.alloc(44 + 16000 * 2 * 10)
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34)
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40)
  await p.route('**/api/content/speak', r => r.fulfill({ contentType: 'audio/wav', body: wav }))
  await p.route('**/api/content/progress', r => { writes++; return r.fulfill({ json: { ok: true } }) })
  await p.route('**/api/content/chapter/**', r => r.fulfill({ json: { id: 'native-chapter', title: '第一章', text: '正文', audio: { ready: false } } }))
  await openStudio(p, fixture.url)
  await openStudioView(p, '有声读物')
  await p.getByRole('button', { name: '打开', exact: true }).click()
  // Real browser AudioContext; instrumentation only observes start/stop/close.
  await p.evaluate(() => {
    window.__TAURI_INTERNALS__ = {}
    const RealAudioContext = window.AudioContext || window.webkitAudioContext
    window.AudioContext = class extends RealAudioContext {
      async close() { window.nativeClosed = true; return super.close() }
      createBufferSource() {
        const source = super.createBufferSource()
        const start = source.start.bind(source)
        const stop = source.stop.bind(source)
        source.start = (...args) => { window.nativeStarted = true; start(...args) }
        source.stop = (...args) => { window.nativeStopped = true; stop(...args) }
        return source
      }
    }
  })
  await p.getByRole('button', { name: '朗读', exact: true }).click()
  await p.getByRole('button', { name: '停止本章播放', exact: true }).waitFor()
  assert.equal(await p.evaluate(() => window.nativeStarted), true)
  await p.getByRole('button', { name: '停止本章播放', exact: true }).click()
  assert.equal(await p.evaluate(() => window.nativeStopped && window.nativeClosed), true)
  assert.equal(writes, 0)
})
