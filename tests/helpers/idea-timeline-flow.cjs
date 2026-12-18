const assert = require("node:assert/strict");
const { randomUUID: uuid } = require("node:crypto");
module.exports = async ({
  page,
  origin,
  db,
  owner,
  id,
  project,
  button,
  shot,
  accessibility,
  logs,
  lose,
}) => {
  const path = origin + "/ideas?view=studio&project=" + project;
  const rpc = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") value",
        args,
      )
    ).rows[0].value;
  const memories = [
    "The last train home. The station had been painted a different shade of blue.",
    "We spent every summer at the little house beside the river.",
    "The morning I bought a one-way ticket, I called my mother from the platform.",
    "The road atlas lived under the passenger seat, folded at the county line.",
    "I found my grandmother’s handwriting on the back of a photograph.",
    "Where did we stop for coffee on that first long drive?",
    "My father taught me to read the departures board before I could read a book.",
    "The first time I crossed the bridge on foot.",
  ];
  const ids = memories.map(() => uuid());
  for (const [i, text] of memories.entries())
    await rpc("save_idea", owner, ids[i], 0, uuid(), text, false, [project]);
  const placement = ids.map((id, i) => ({
    id,
    width: 252,
    x: 35 + (i % 4) * 282,
    y: 60 + Math.floor(i / 4) * 209,
    color: "cream",
    group_id: null,
    expanded: false,
  }));
  await rpc("save_canvas", owner, project, project, 0, uuid(), "Canvas", "[]", JSON.stringify(placement));
  const chapters = [
    { id: uuid(), name: "Coming home", document_id: id, cards: ids.slice(0, 3), collapsed: false },
    { id: uuid(), name: "Early years", document_id: null, cards: ids.slice(3), collapsed: false },
  ];
  await rpc("save_storyboard", owner, project, project, 0, uuid(), JSON.stringify(chapters));
  await rpc("mark_idea", owner, ids[3], 0, uuid(), true, [id]);
  const seed = (n, start, end, theme, approx = false) =>
    rpc("save_idea_event", owner, ids[n], 0, uuid(), start, end, approx, theme);
  await seed(0, "2024-03-12", null, "Homecoming");
  await seed(3, "1998-08", null, "On the road");
  await seed(6, "1991", null, "Family", true);
  await seed(7, "2016-04-04", null, "On the road");
  const protectedState = async () => [
    await rpc("storyboard", owner, project, project),
    await rpc("idea_canvas", owner, project, project),
    (await db.query("select * from writing_documents order by id")).rows,
    (await db.query("select * from writing_ideas order by id")).rows,
  ];
  const before = await protectedState();
  const click = (name, root) => button(name, root).click();
  const ready = () =>
    page.waitForFunction(() => document.querySelector(".tl-status")?.textContent === "Saved");
  const enter = async () => {
    await page.goto(path);
    await click("Timeline");
    await ready();
  };
  const rows = page.locator("[data-event]");
  const event = (n) => page.locator('[data-event="' + ids[n] + '"]');
  const details = (n) => click("Event details", event(n));
  const filter = page.getByLabel("Date filter");
  const theme = page.getByLabel("Theme filter");
  const themeField = page.getByLabel("Theme (optional)", { exact: true });
  const date = async (label, year, month, day) => {
    const root = page.getByRole("group", { name: label, exact: true });
    await root.getByLabel("Year", { exact: true }).fill(year);
    if (month) await root.getByLabel("Month", { exact: true }).selectOption(month);
    if (day) await root.getByLabel("Day", { exact: true }).selectOption(day);
  };
  const save = async () => {
    await click("Save details");
    await ready();
  };
  const order = async () => rows.evaluateAll((nodes) => nodes.map((n) => n.dataset.event));
  if (process.env.IDEA_TIMELINE_DEMO) {
    // Optional paced recording. Synthetic project, normal UI and the same SQL fixture.
    const pause = (ms = 1100) => page.waitForTimeout(ms);
    await seed(2, "2000-02-29", null, "Departure");
    await seed(4, "2019-11", null, "Family");
    await page.goto(path);
    await button("Timeline").waitFor();
    await pause();
    await click("Timeline");
    await ready();
    await pause(1600);
    await click("Decades");
    await pause();
    const jump = (name) =>
      page.getByRole("navigation", { name: "Jump to period" }).getByRole("button", { name }).click();
    await jump(/Undated/);
    await pause();
    await details(1);
    await pause(650);
    await click("Date range");
    await pause(450);
    await date("From", "1993");
    await pause(500);
    await date("To", "1997", "08");
    await pause(500);
    await page.getByLabel("Approximate", { exact: true }).check();
    await themeField.fill("Family");
    await pause(1600);
    await save();
    await pause(500);
    await jump(/1990s/);
    await pause(1800);
    await theme.selectOption("Family");
    await pause(1700);
    await click("Years");
    await pause(1600);
    assert.deepEqual(await order(), [ids[6], ids[1], ids[4]]);
    assert.deepEqual(await protectedState(), before);
    return;
  }
  await enter();
  await details(1);
  await click("Date range");
  await date("From", "1993");
  await date("To", "1992");
  assert(await button("Save details").isDisabled());
  await date("To", "1997", "08");
  await page.getByLabel("Approximate", { exact: true }).check();
  await themeField.fill("Family");
  await shot("range");
  await accessibility(".ic-popup");
  await save();
  await details(2);
  await click("One date");
  await date("When", "2001", "02", "29");
  assert(await button("Save details").isDisabled());
  await date("When", "2000");
  await themeField.fill("Departure");
  lose();
  await click("Save details");
  await click("Retry");
  await ready();
  await details(4);
  await click("One date");
  await date("When", "2019", "11");
  await themeField.fill("Family");
  await page.context().setOffline(true);
  await click("Save details");
  await button("Retry").waitFor();
  await page.context().setOffline(false);
  await ready();
  await details(5);
  await themeField.fill("On the road");
  await save();
  await enter();
  assert.deepEqual(
    await order(),
    [6, 1, 3, 2, 7, 4, 0, 5].map((n) => ids[n]),
  );
  await shot("timeline");
  await accessibility(".idea-timeline");
  await click("Decades");
  assert.equal(await page.locator(".tl-block").count(), 5);
  await shot("decades");
  await click("Months");
  await page.getByRole("heading", { name: "August 1998", exact: true }).waitFor();
  await page.getByRole("heading", { name: "1993", exact: true }).waitFor();
  await page
    .getByRole("navigation", { name: "Jump to period" })
    .getByRole("button", { name: /Undated/ })
    .click();
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Undated");
  await filter.selectOption("approx");
  assert.deepEqual(await order(), [ids[6], ids[1]]);
  await filter.selectOption("range");
  assert.deepEqual(await order(), [ids[1]]);
  await filter.selectOption("undated");
  assert.deepEqual(await order(), [ids[5]]);
  await filter.selectOption("dated");
  await theme.selectOption("Family");
  assert.deepEqual(await order(), [ids[6], ids[1], ids[4]]);
  await page.getByLabel("Search timeline").fill("photograph");
  assert.deepEqual(await order(), [ids[4]]);
  await page.getByLabel("Search timeline").fill("no matching events");
  await click("Clear filters");
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Years");
  await shot("mobile");
  await page.setViewportSize({ width: 320, height: 760 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await details(3);
  await click("Date range");
  await shot("phone-range");
  assert(
    await page.evaluate(
      () =>
        document.querySelector(".ic-popup").scrollWidth <= document.querySelector(".ic-popup").clientWidth,
    ),
  );
  await click("Undated");
  await save();
  await filter.selectOption("undated");
  assert.equal(await rows.count(), 2);
  await filter.selectOption("all");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await details(0);
  await date("When", "2023");
  await rpc("save_idea_event", owner, ids[0], 1, uuid(), "2022", null, false, "Homecoming");
  await click("Save details");
  await button("Discard & reload").waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await click("Discard & reload");
  await ready();
  assert.equal(await event(0).locator(".tl-when").innerText(), "2022");
  assert.deepEqual(await protectedState(), before);
  await click("Back to canvas");
  await click("Storyboard");
  await page.waitForFunction(() => document.querySelector(".sb-state")?.textContent === "Saved");
  assert.deepEqual(
    await page
      .locator(".sb-lane")
      .first()
      .locator("article")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.note)),
    ids.slice(0, 3),
  );
  await click("Back to canvas");
  await click("Timeline");
  await ready();
  await click("Edit thought", event(5));
  await page.getByLabel("Thought", { exact: true }).fill("How far had we driven before breakfast?");
  await click("Done");
  await event(5).getByText("How far had we driven before breakfast?").waitFor();
  await ready();
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    localStorage.setItem("uno-writing-language", "es");
    localStorage.setItem("uno-writing-theme", "dark");
  });
  await page.reload();
  await click("Cronología");
  await page.getByText("Guardado", { exact: true }).waitFor();
  await shot("tablet");
  await accessibility(".idea-timeline");
  await page.evaluate(() => {
    localStorage.setItem("uno-writing-language", "en");
    localStorage.setItem("uno-writing-theme", "light");
  });
  assert.equal(logs.filter((l) => l.key.includes("/activity") && l.method !== "GET").length, 0);
  assert(!logs.some((l) => l.key.startsWith("/workspace/documents/") && l.method === "PUT"));
  if (process.env.IDEA_TIMELINE_SCALE) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const count of [25, 100, 250, 500]) {
      const n = Number((await db.query("select count(*) from writing_ideas")).rows[0].count);
      await db.query(
        "select workspace_save_idea($1,gen_random_uuid(),0,gen_random_uuid(),'Travel memory '||v,false,array[$2::uuid]) from generate_series(1,$3::int) v",
        [owner, project, count - n],
      );
      await db.query(
        "select workspace_save_idea_event($1,i.id,0,gen_random_uuid(),(1980+row_number() over ()%40)::text||'-09-22',null,false,'Travel') from writing_ideas i where not exists(select from writing_idea_events e where e.idea_id=i.id)",
        [owner],
      );
      await page.goto(path);
      await button("Timeline").waitFor();
      const start = Date.now();
      await click("Timeline");
      await ready();
      assert.equal(await rows.count(), Math.min(count, 80));
      await page.getByText(count + " thoughts", { exact: true }).waitFor();
      const opened = Date.now();
      await page.getByLabel("Search timeline").fill("grandmother");
      await page.waitForFunction(() => document.querySelectorAll("[data-event]").length === 1);
      console.log({ count, open: opened - start, filter: Date.now() - opened });
      if (count > 80) {
        await page.getByLabel("Search timeline").fill("");
        await click("Next page");
        await click("Previous page");
        await page
          .getByRole("navigation", { name: "Jump to period" })
          .getByRole("button", { name: /Undated/ })
          .click();
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Undated");
        assert.equal(await rows.count(), count % 80 || 80);
      }
    }
  }
  console.log(
    "PASS Timeline dates, date precision, conflict, offline, retry, chronological order, groups, filters, keyboard focus, edit, original chapter order, canvas, pins, links and manuscripts",
  );
};
