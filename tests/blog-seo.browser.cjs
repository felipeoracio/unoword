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
    assert.equal(await staticPage.getByRole("link", { name: /Read .* on Substack/ }).count(), 2);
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
    await page.getByRole("link", { name: "Terms of Service", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Terms of service" }).waitFor();
    assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "noindex, nofollow");
    await page.getByRole("link", { name: "Back to UnoWord" }).click();
    await page.getByRole("heading", { level: 1, name: /Your ideas deserve/ }).waitFor();
    assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "index, follow");
    assert.equal(await page.locator("script[type='application/ld+json']").count(), 1);
    assert.deepEqual(errors, []);
    console.log("Blog HTML, resource links, private shell, responsive layout, and metadata navigation verified.");
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
