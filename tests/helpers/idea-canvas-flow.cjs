const assert = require("node:assert/strict");
module.exports = async ({ page, origin, owner, db, button, logs, sleep, shot, accessibility, lose }) => {
  const writes = () => logs.filter((l) => l.key === "/workspace/ideas/canvas/save").length;
  const ready = async () => {
    await page
      .locator(".ic-status")
      .getByText("Saved", { exact: true })
      .waitFor({ state: "attached", timeout: 5000 });
  };
  const rect = async (el) => {
    await el.waitFor();
    return el.boundingBox();
  };
  const notes = page.locator(".ic-note");
  const click = (name) => button(name).click();
  const saved = () =>
    page.waitForFunction(() => document.querySelector(".ic-status")?.textContent === "Saved");
  async function drag(el, dx, dy, offset = { x: 74, y: 68 }) {
    const b = await rect(el),
      x = b.x + offset.x,
      y = b.y + offset.y;
    await page.mouse.move(x, y);
    await page.mouse.down();
    const count = writes();
    await page.mouse.move(x + dx, y + dy, { steps: 9 });
    assert.equal(writes(), count, "No persistence during drag");
    await page.mouse.up();
    await sleep(100);
  }
  const name = async (v) => {
    await page.getByLabel("Name", { exact: true }).fill(v);
    await click("Save");
    await saved();
  };
  const arrange = () => page.getByRole("button", { name: /^Arrange/ }).click();
  const at = async (el, x, y) => {
    const b = await rect(el);
    assert(Math.abs(b.x - x) < 2 && Math.abs(b.y - y) < 2, JSON.stringify({ actual: b, x, y }));
  };
  await page.goto(origin + "/ideas?view=studio");
  await saved();
  const texts = [
    "The smell of coffee on the platform.",
    "Where were we going that summer?",
    "The last train home",
    "My father’s leather suitcase.",
  ];
  for (const text of texts) {
    await click("Capture thought");
    await page.getByLabel("New thought", { exact: true }).fill(text);
    await click("Capture Thought");
    await notes.filter({ hasText: text }).waitFor();
    await saved();
  }
  await click("Fit all");
  await saved();
  const a = notes.filter({ hasText: "coffee" }),
    b = notes.filter({ hasText: "summer" }),
    c = notes.filter({ hasText: "last train" }),
    d = notes.filter({ hasText: "suitcase" });
  await page.getByTitle("Reset zoom").click();
  await click("Fit all");
  async function place(note, x, y) {
    const b = await rect(note);
    await drag(note, x - b.x, y - b.y);
    await saved();
  }
  await place(a, 140, 230);
  await place(b, 454, 236);
  await place(c, 880, 272);
  await place(d, 912, 535);
  await click("Fit all");
  await page.locator(".ic-stage").click({ position: { x: 44, y: 44 } });
  await a.locator("button").first().click();
  await b.locator("button").first().click();
  assert.equal(await page.locator("[data-selected=true]").count(), 2);
  const ba = await rect(a),
    bb = await rect(b);
  await drag(a, 18, 31);
  await saved();
  await at(b, bb.x + 18, bb.y + 31);
  await at(a, ba.x + 18, ba.y + 31);
  await click("New group");
  await name("Early memories");
  const group = page.locator(".ic-group").first();
  const prev = await rect(a);
  await drag(group, 40, 30, { x: 88, y: 22 });
  await saved();
  await at(a, prev.x + 40, prev.y + 30);
  await arrange();
  await click("Blue");
  await click("Done");
  await saved();
  assert.equal(await b.getAttribute("data-color"), "blue");
  await click("Undo layout");
  await saved();
  assert.equal(await b.getAttribute("data-color"), "cream");
  await click("Redo layout");
  await saved();
  const before = await rect(c);
  await drag(c, -25, 20);
  await saved();
  await arrange();
  await click("Sage");
  await click("Done");
  await saved();
  await click("Clear selection");
  await shot("canvas");
  await accessibility(".idea-canvas");
  const point = await rect(a);
  await page.reload();
  await saved();
  await at(a, point.x, point.y);
  assert.equal(await a.getAttribute("data-color"), "blue");
  assert.equal(await a.getAttribute("data-group-id"), await group.getAttribute("data-group"));
  const originA = await rect(a);
  await drag(a, 15, 320);
  await saved();
  assert.equal(await a.getAttribute("data-group-id"), "");
  await drag(a, -15, -320);
  await saved();
  await at(a, originA.x, originA.y);
  assert.equal(await a.getAttribute("data-group-id"), await group.getAttribute("data-group"));
  await click("Clear selection");
  await click("Zoom in");
  assert.equal(await page.getByTitle("Reset zoom").textContent(), "125%");
  await page.getByTitle("Reset zoom").click();
  await drag(page.locator(".ic-stage"), 20, -15, { x: 20, y: 20 });
  await at(a, point.x + 20, point.y - 15);
  await click("Canvas settings");
  await page.getByLabel("Snap to grid").check();
  await click("Close");
  await drag(c, 51, 19);
  await saved();
  const xy = await c.evaluate((n) => [
    new DOMMatrix(n.style.transform).e,
    new DOMMatrix(n.style.transform).f,
  ]);
  assert(xy.every((x) => x % 20 === 0));
  await click("Canvas settings");
  await page.getByLabel("Snap to grid").uncheck();
  await click("Close");
  const last = await rect(d);
  lose();
  await drag(d, 30, 14);
  await button("Retry").waitFor();
  await click("Retry");
  await saved();
  await page.reload();
  await saved();
  await at(d, last.x + 30, last.y + 14);
  const cd = await page.context().newCDPSession(page);
  const touch = (type, points) =>
    cd.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  // Pan the right-hand card into the tablet viewport before touching it.
  await drag(page.locator(".ic-stage"), -310, 0, { x: 760, y: 32 });
  await page.setViewportSize({ width: 1024, height: 900 });
  await sleep(220);
  const tc = await rect(c);
  await touch("touchStart", [[tc.x + 72, tc.y + 75]]);
  await touch("touchMove", [[tc.x + 114, tc.y + 95]]);
  await touch("touchEnd", []);
  await sleep(150);
  await saved();
  await at(c, tc.x + 42, tc.y + 20);
  await touch("touchStart", [
    [300, 600],
    [450, 600],
  ]);
  await touch("touchMove", [
    [270, 600],
    [480, 600],
  ]);
  await touch("touchEnd", []);
  await sleep(150);
  assert.notEqual(await page.getByTitle("Reset zoom").textContent(), "100%");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sleep(220);
  await click("Fit all");
  await c.getByRole("button", { name: "Edit thought" }).click();
  await page.getByLabel("Thought", { exact: true }).fill("The last train home, just before the rain.");
  await click("Done");
  await c.getByText(/just before the rain/).waitFor();
  const wide = await rect(c);
  await drag(c, 40, 0, { x: wide.width - 10, y: wide.height - 10 });
  await saved();
  assert.equal(Math.round((await rect(c)).width), Math.round(wide.width + 40));
  await c.getByRole("button", { name: "Expand thought" }).click();
  await saved();
  assert((await rect(c)).height > wide.height);
  await c.getByRole("button", { name: "Collapse thought" }).click();
  await saved();
  await page.locator(".ic-stage").focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Thought", { exact: true }).waitFor();
  await click("Done");
  await page.locator(".ic-stage").focus();
  const keyStart = await rect(c);
  await page.keyboard.press("ArrowRight");
  await saved();
  await at(c, keyStart.x + 20, keyStart.y);
  await page.context().setOffline(true);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector(".ic-status").textContent.includes("Offline"));
  await page.context().setOffline(false);
  await saved();
  await at(c, keyStart.x + 40, keyStart.y);
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Fit all");
  await shot("phone-canvas");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await sleep(200);
  await click("Fit all");
  await click("New board");
  await name("Scenes");
  await page.waitForFunction(
    () => document.querySelector("select[aria-label=Board]")?.selectedOptions[0]?.textContent === "Scenes",
  );
  await click("Find a thought");
  await page.locator(".ic-results button").filter({ hasText: "coffee" }).click();
  await saved();
  await a.waitFor();
  await page.getByLabel("Board", { exact: true }).selectOption(owner);
  await saved();
  await group.waitFor();
  console.log(
    "PASS creation, repeated drags, multi-select, group motion, membership, colors, undo/redo, reload, pan, zoom, grid, retries, touch and named boards",
  );
  for (const count of [25, 100, 250, 500]) {
    const n = Number((await db.query("select count(*) from writing_ideas")).rows[0].count);
    await db.query(
      "select workspace_save_idea($1,gen_random_uuid(),0,gen_random_uuid(),'Memory '||v,false,'{}') from generate_series(1,$2::int) v",
      [owner, count - n],
    );
    const start = Date.now();
    await page.reload();
    await page.getByText(count + " thoughts", { exact: true }).waitFor();
    const load = Date.now() - start;
    const rendered = await notes.count();
    const visibleId = await notes.evaluateAll(
      (nodes) =>
        nodes.find((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.top > 120 &&
            r.bottom < 900 &&
            r.left > 0 &&
            r.right < 1400 &&
            document.elementFromPoint(r.x + 74, r.y + 68)?.closest("[data-card]") === n
          );
        })?.dataset.card,
    );
    assert(visibleId);
    const visible = page.locator('[data-card="' + visibleId + '"]');
    const writesBefore = writes();
    await page.evaluate(() => {
      window.gaps = [];
      let last = performance.now();
      const read = (now) => {
        window.gaps.push(now - last);
        last = now;
        window.trackFrame = requestAnimationFrame(read);
      };
      window.trackFrame = requestAnimationFrame(read);
    });
    const t0 = Date.now();
    await drag(visible, 12, 14);
    await saved();
    const p95 = await page.evaluate(() => {
      cancelAnimationFrame(window.trackFrame);
      return Math.round(window.gaps.sort((a, b) => a - b)[Math.floor(window.gaps.length * 0.95)]);
    });
    assert.equal(writes() - writesBefore, 1);
    const move = Date.now() - t0;
    const fitStart = Date.now();
    await click("Fit all");
    await page.waitForFunction((n) => document.querySelectorAll(".ic-note").length === n, count);
    console.log(JSON.stringify({ count, load, rendered, move, p95, fit: Date.now() - fitStart }));
    await page.getByTitle("Reset zoom").click();
    await click("Find a thought");
    await page.locator(".ic-results button").first().click();
  }
};
