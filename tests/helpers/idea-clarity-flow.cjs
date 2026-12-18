// Browser interactions use fixed coaching responses and the production SQL for all writes.
const assert = require("node:assert/strict"),
  uuid = require("node:crypto").randomUUID;
module.exports = async ({ page, origin, db, owner, id, project, button, shot, accessibility, logs }) => {
  const thoughts = [
    "My sister folded the old map along the river.",
    "At the last ferry, we watched the town disappear.",
    "Years later I found the map in my desk.",
    "A newspaper clipping from the spring flood.",
  ];
  const ids = thoughts.map(() => uuid());
  const call = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") v",
        args,
      )
    ).rows[0].v;
  for (const [n, body] of thoughts.entries())
    await call("save_idea", owner, ids[n], 0, uuid(), body, false, [project]);
  const protectedState = async () => [
    (await db.query("select * from writing_ideas order by id")).rows,
    (await db.query("select * from writing_documents where title<>'My outline' order by id")).rows,
    await call("storyboard", owner, project, project).then(({ documents, ...layout }) => layout),
    await call("idea_timeline", owner, project, project),
  ];
  const before = await protectedState();
  const source = uuid();
  const requests = [];
  let status = 200;
  await page.route("**/api/workspace/projects/resources?*", (route) =>
    route.fulfill({
      json: [
        { resource_kind: "source", id: source, title: "River archives", allowed: true },
        { resource_kind: "source", id: uuid(), title: "Muted", allowed: false },
      ],
    }),
  );
  await page.route("**/api/workspace/ideas/clarity", async (route) => {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    const refs = payload.cards.map((c) => c.id);
    const item = (title, question, cards = refs) => ({ title, question, cards });
    const items = {
      connections: [item("Recalls", "What changes when you look back at the map?", refs.slice(0, 2))],
      themes: [
        item("Distance and memory", "What does distance reveal about this place?"),
        item("Traces of home", "What does the map preserve?", refs.slice(0, 2)),
      ],
      organize: [item("Leaving town", "How might the map frame the crossing?")],
      deeper: [item("The folds", "Which detail of the map do you remember most?")],
      gaps: [item("Time between", "How might the years between these memories matter?")],
      outline: [
        item("The crossing", "What did you notice at the ferry?", refs.slice(0, 2)),
        item("Rediscovery", "What changed over the years?", refs.slice(2)),
      ],
    }[payload.action];
    await page.waitForTimeout(240);
    await route.fulfill({
      status,
      json: status === 200 ? { request_id: payload.request_id, items } : { detail: "failed" },
    });
  });
  const click = (name) => button(name).click();
  const open = () => click("Clarity Assistant");
  const review = async () => {
    await click("Get suggestions");
    await page.locator(".cl-review").waitFor();
  };
  const saved = () => page.locator(".cl-bottom").getByText("Saved", { exact: true }).waitFor();
  const choose = async (n) => page.getByRole("checkbox", { name: thoughts[n] }).check();
  const dialog = "dialog[open]";
  const canvas = () => call("idea_canvas", owner, project, project);
  const map = () => call("idea_map", owner, project, project);
  const pause = async (ms = 900) => {
    if (process.env.IDEA_CLARITY_DEMO) await page.waitForTimeout(ms);
  };
  await page.goto(origin + "/ideas?view=studio&project=" + project);
  await open();
  assert.equal(requests.length, 0);
  assert(await button("Get suggestions").isDisabled());
  await click("Discover themes");
  for (const n of [0, 1, 2]) await choose(n);
  await shot("setup");
  await accessibility(dialog);
  await pause(1400);
  await review();
  assert.deepEqual(
    requests[0].cards.map((c) => c.id),
    ids.slice(0, 3),
  );
  assert.equal(requests[0].context_scope, "none");
  assert(!JSON.stringify(requests[0]).includes("map along"));
  assert.equal((await canvas()).groups.length, 0);
  await page.locator(".cl-review summary").first().click();
  await shot("themes");
  await accessibility(dialog);
  await pause(1300);
  await button("Dismiss").last().click();
  await click("Edit");
  await pause();
  await page.getByLabel("Suggestion title").fill("The places we carry");
  await click("Review");
  await pause(1200);
  await click("Create group");
  await saved();
  assert.equal((await canvas()).groups[0].name, "The places we carry");
  assert.equal((await canvas()).items.filter((r) => r.place.group_id).length, 3);
  await pause();
  if (process.env.IDEA_CLARITY_DEMO) {
    await click("Close");
    await page.locator(".ic-group").getByText("The places we carry").waitFor();
    const group = await page.locator(".ic-group").boundingBox();
    assert(group.x > 0 && group.y > 0 && group.x + group.width < 1440);
    await pause(1600);
    await shot("grouped");
    await click("Undo layout");
    await page.waitForFunction(() => document.querySelector(".ic-status").textContent === "Saved");
    await click("Fit all");
    await pause(1200);
    assert.deepEqual(await protectedState(), before);
    return;
  }
  await click("Undo last change");
  assert.equal((await canvas()).groups.length, 0);
  await click("Restore");
  await click("New request");
  await click("Find connections");
  await page.getByLabel("Additional AI context").selectOption("selected_resources");
  await page.getByLabel("River archives").check();
  assert.equal(await page.getByText("Muted").count(), 0);
  await review();
  assert.deepEqual(requests[1].selected_resources, [{ kind: "source", id: source }]);
  await click("Edit");
  await click("Reverse direction");
  await click("Review");
  await shot("connection");
  await click("Add connection");
  await saved();
  assert.deepEqual((await map()).links, [{ source: ids[1], target: ids[0], label: "Recalls" }]);
  await click("Undo last change");
  await page.waitForFunction(() => document.querySelector(".cl-bottom [role=status]").textContent === "");
  assert.equal((await map()).links.length, 0);
  await click("New request");
  await click("Explore deeper");
  assert(await button("Get suggestions").isDisabled());
  await click("Clear");
  await choose(1);
  await page.getByLabel("Additional AI context").selectOption("profile_only");
  await review();
  assert.equal(requests[2].cards.length, 1);
  assert.deepEqual(requests[2].selected_resources, []);
  await click("Accept");
  const dl = page.waitForEvent("download");
  await click("Download questions · 1");
  assert.equal((await dl).suggestedFilename(), "UnoWord-Clarity.txt");
  await click("Undo");
  await click("New request");
  await click("Identify gaps");
  status = 429;
  await click("Get suggestions");
  await page
    .getByRole("alert")
    .filter({ hasText: /allowance/ })
    .waitFor();
  const retry = requests.at(-1).request_id;
  status = 503;
  await click("Get suggestions");
  await page.getByText(/Couldn’t get guidance/).waitFor();
  assert.equal(requests.at(-1).request_id, retry);
  status = 200;
  await review();
  await click("New request");
  await click("Suggest organization");
  await click("Select board");
  await page.getByLabel("Additional AI context").selectOption("current_project");
  await review();
  await click("Edit");
  await page.getByRole("checkbox", { name: thoughts[3] }).uncheck();
  await click("Review");
  await click("Create group");
  await saved();
  assert.equal((await canvas()).items.filter((r) => r.place.group_id).length, 3);
  await click("New request");
  await click("Suggest an outline");
  await page.getByRole("combobox", { name: "Structure" }).selectOption("custom");
  await page.getByLabel("Outline structure").fill("By place");
  await review();
  await button("Move up").last().click();
  await button("Accept").first().click();
  await button("Accept").click();
  await shot("outline");
  await click("Preview outline · 2");
  await page.locator(".sb-preview").waitFor();
  assert.equal(await page.locator(".sb-preview h3").first().textContent(), "Rediscovery");
  assert.equal((await db.query("select count(*) from writing_documents")).rows[0].count, "2");
  assert.deepEqual(await protectedState(), before);
  await click("Create new document");
  await page.getByText(/Your outline is saved/).waitFor();
  await click("Close");
  await click("Close");
  const approved = (await db.query("select * from writing_documents where title='My outline'")).rows[0];
  assert.equal(approved.ai_allowed, false);
  assert(approved.plain_text.includes(thoughts[1]));
  assert(!approved.plain_text.includes("What did you notice"));
  assert.deepEqual(await protectedState(), before);
  assert.equal((await db.query("select count(*) from writing_documents")).rows[0].count, "3");
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await open();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("Select board");
  await shot("phone");
  await accessibility(dialog);
  assert(await page.locator(dialog).evaluate((d) => d.scrollWidth <= d.clientWidth));
  await click("Close");
  await page.evaluate(() => {
    localStorage.setItem("uno-writing-language", "es");
    localStorage.setItem("uno-writing-theme", "dark");
  });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.reload();
  await click("Asistente de claridad");
  await click("Todo el tablero");
  await shot("tablet");
  await accessibility(dialog);
  assert.equal(requests.length, 8);
  assert(!logs.some((l) => l.key.startsWith("/workspace/activity") && l.method !== "GET"));
  console.log(
    "PASS Clarity 6 modes, consent, edit, dismiss, undo, map links, quota, retry, outline, manuscript independence, dark tablet and phone",
  );
};
