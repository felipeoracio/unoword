const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("./node_modules/playwright");
const dist = path.resolve("frontend/dist");
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp", ".xml": "application/xml", ".png": "image/png", ".ico": "image/x-icon" };
// Exercise the actual emitted files using Vercel's intended route behavior.
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (pathname.startsWith("/api/")) { res.writeHead(503, { "Content-Type": "application/json" }).end('{"detail":"offline fixture"}'); return; }
  const normalized = pathname.replace(/\/+$/, "") || "/";
  let file = path.join(dist, normalized);
  if (normalized === "/") file = path.join(dist, "index.html");
  else if (["/privacy", "/terms", "/support", "/blog"].includes(normalized) || normalized.startsWith("/blog/"))
    file = path.join(dist, normalized, "index.html");
  else if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(dist, "app-shell.html");
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }).end(fs.readFileSync(file));
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE, args: ["--no-sandbox"] });
  try {
    const plain = await browser.newContext({ javaScriptEnabled: false });
    const staticPage = await plain.newPage();
    await staticPage.goto(origin + "/blog");
    await staticPage.getByRole("heading", { level: 1, name: "Build a writing habit, one word at a time." }).waitFor();
    assert.equal(await staticPage.getByRole("link", { name: /^Read / }).count(), 10);
    for (const [slug, heading, phrase] of [
      ["how-many-words-should-you-write-a-day", "How Many Words Should You Write a Day?", "Start with your actual writing capacity"],
      ["how-to-track-writing-progress", "How to Track Writing Progress Without Counting Every Word", "Choose a measure that fits the work"],
      ["how-to-find-time-to-write-with-a-full-time-job", "How to Find Time to Write With a Full-Time Job", "Make your schedule specific"],
      ["how-to-organize-memoir-ideas", "How to Organize Memoir Ideas Before You Start Writing", "Turn memories into scene cards"],
      ["how-to-finish-a-first-draft", "How to Finish a First Draft Without Editing Every Sentence", "Define what a finished first draft means"],
      ["how-to-outline-a-personal-essay", "How to Outline a Personal Essay Around One Meaningful Moment", "Choose one moment"],
      ["how-to-get-back-into-writing-after-a-break", "How to Get Back Into Writing After a Break", "Minutes 1–3"],
      ["how-to-use-ai-for-writing-ideas", "How to Use AI for Writing Ideas Without Losing Your Voice", "Ask for questions before asking for ideas"],
      ["build-writing-habits-paradigm-shift", "How to Build a Writing Habit Through Paradigm Shifting", "25-100 words a day"],
      ["what-to-write-when-you-have-nothing-to-say", "What to Write When You Have Nothing to Say", "Act as my personal writing coach"],
    ]) {
      await staticPage.goto(origin + "/blog/" + slug);
      await staticPage.getByRole("heading", { level: 1, name: heading }).waitFor();
      assert.ok((await staticPage.locator("article").innerText()).includes(phrase));
      assert.equal(await staticPage.locator("link[rel=canonical]").getAttribute("href"), "https://unoword.app/blog/" + slug);
    }
    await staticPage.goto(origin + "/editor");
    assert.equal(await staticPage.locator("meta[name=robots]").getAttribute("content"), "noindex, nofollow");
    await plain.close();
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage(); const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Blog", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Build a writing habit, one word at a time." }).waitFor();
    await page.waitForFunction(() => document.title.includes("UnoWord Blog"));
    assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), "https://unoword.app/blog");
    assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "index, follow");
    await page.reload();
    await page.getByRole("heading", { level: 1, name: "Build a writing habit, one word at a time." }).waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole("link", { name: "Read What to Write When You Have Nothing to Say", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "What to Write When You Have Nothing to Say" }).waitFor();
    await page.waitForFunction(() => document.title === "What to Write When You Have Nothing to Say | UnoWord Blog");
    assert.equal(await page.locator("meta[property='og:type']").getAttribute("content"), "article");
    assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), "https://unoword.app/blog/what-to-write-when-you-have-nothing-to-say");
    assert.equal(await page.locator("pre code").count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.reload();
    await page.getByRole("heading", { level: 1, name: "What to Write When You Have Nothing to Say" }).waitFor();
    await page.getByRole("link", { name: "How to Build a Writing Habit Through Paradigm Shifting", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "How to Build a Writing Habit Through Paradigm Shifting" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole("link", { name: "Terms of Service", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Terms of service" }).waitFor();
    assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "noindex, nofollow");
    await page.getByRole("link", { name: "Back to UnoWord" }).click();
    await page.getByRole("heading", { level: 1, name: /Your ideas deserve/ }).waitFor();
    assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "index, follow");
    assert.equal(await page.locator("script[type='application/ld+json']").count(), 1);
    assert.deepEqual(errors, []);
    console.log("Blog HTML, both native articles, private shell, responsive article layout, and metadata navigation verified.");
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
