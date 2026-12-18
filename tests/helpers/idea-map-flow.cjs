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
  const thoughts = [
    "My grandmother’s kitchen always smelled of cinnamon.",
    "A one-way ticket tucked inside an old atlas.",
    "The house was gone, but the apple tree was still there.",
    "What makes a place feel like home?",
    "A stranger made room for me at the table.",
    "The first time I cooked her recipe for someone else.",
  ];
  const ids = thoughts.map(() => uuid()).sort();
  for (const [n, body] of thoughts.entries())
    await rpc("save_idea", owner, ids[n], 0, uuid(), body, false, [project]);
  const places = ids.map((id, i) => ({
    id,
    x: 160 + i * 300,
    y: 208,
    width: 260,
    color: "cream",
    group_id: null,
    expanded: false,
  }));
  await rpc("save_canvas", owner, project, project, 0, uuid(), "Canvas", "[]", JSON.stringify(places));
  await rpc(
    "save_storyboard",
    owner,
    project,
    project,
    0,
    uuid(),
    JSON.stringify([
      { id: uuid(), name: "Homecoming", document_id: id, collapsed: false, cards: ids.slice().reverse() },
    ]),
  );
  await rpc("mark_idea", owner, ids[0], 0, uuid(), true, [id]);
  await rpc("save_idea_event", owner, ids[1], 0, uuid(), "2007-06", "2008", true, "Leaving");
  const originals = async () => [
    await rpc("idea_canvas", owner, project, project),
    await rpc("storyboard", owner, project, project),
    await rpc("idea_timeline", owner, project, project),
    (await db.query("select * from writing_documents order by id")).rows,
  ];
  const before = await originals();
  const map = () => rpc("idea_map", owner, project, project);
  const demo = !!process.env.IDEA_MAP_DEMO;
  const pause = async (time = 700) => {
    if (demo) await page.waitForTimeout(time);
  };
  const click = (name, root) => button(name, root).click();
  const stage = page.locator(".mind-map .ic-stage");
  const node = (i) => page.locator('[data-card="' + ids[i] + '"]');
  const line = (a, b) => page.locator('[data-link="' + ids[a] + ":" + ids[b] + '"] path');
  const saved = () =>
    page.waitForFunction(() => document.querySelector(".mm-status")?.textContent === "Saved");
  const enter = async () => {
    await page.goto(path);
    await click("Mind Map");
    await saved();
  };
  const pick = (i) => click("Select " + thoughts[i].slice(0, 56), node(i));
  const writes = () => logs.filter((l) => l.key === "/workspace/ideas/map/save").length;
  const move = async (i, x, y) => {
    const b = await node(i).boundingBox(),
      s = await stage.boundingBox(),
      previous = writes();
    await page.mouse.move(b.x + 75, b.y + 73);
    await page.mouse.down();
    await page.mouse.move(s.x + x + 75, s.y + y + 73, { steps: demo ? 24 : 7 });
    assert.equal(writes(), previous);
    await page.mouse.up();
    await saved();
    assert.equal(writes(), previous + 1);
  };
  const connect = async (a, b, label) => {
    await click("Connect thought", node(a));
    await pause(550);
    await page.locator(".mm-results button").filter({ hasText: thoughts[b] }).click();
    await pause(500);
    if (label) await page.getByLabel("Relationship (optional)").fill(label);
    await pause(700);
    await click("Save connection");
    await saved();
    await line(a, b).waitFor({ state: "attached" });
  };
  await enter();
  assert.equal(await page.locator(".mm-node").count(), 6);
  const positions = [
    [98, 60],
    [594, 32],
    [98, 500],
    [594, 318],
    [1084, 140],
    [1084, 534],
  ];
  for (let i = 0; i < 6; i++) await move(i, ...positions[i]);
  await pick(3);
  await click("Central theme");
  await saved();
  await connect(3, 0, "Roots");
  await connect(3, 1, "Leaving");
  await connect(3, 2, "Returning");
  await connect(3, 4, "Belonging");
  await click("Clear selection");
  await shot("map");
  await accessibility(".mind-map");
  if (demo) {
    await pause(1300);
    await connect(4, 5, "Inspired");
    await pause(1100);
    await move(5, 1084, 445);
    await pause(950);
    await node(3)
      .getByRole("button", { name: /^Related thoughts/ })
      .click();
    await pause(1200);
    await page.locator(".mm-relation").filter({ hasText: thoughts[4] }).locator("button").first().click();
    await pause(1250);
    await click("Fit all");
    await click("Clear selection");
    await pause(1650);
    assert.equal((await map()).links.length, 5);
    assert.deepEqual(await originals(), before);
    return;
  }
  await connect(4, 5, "");
  await pick(3);
  assert.equal(await page.locator('[data-near="true"]').count(), 4);
  await click("Focus branch");
  assert.equal(await page.locator(".mm-node").count(), 5);
  await click("Expand branch");
  assert.equal(await page.locator(".mm-node").count(), 6);
  await click("Show all");
  await node(4)
    .getByRole("button", { name: /^Related thoughts/ })
    .click();
  await page
    .locator(".mm-relation")
    .filter({ hasText: thoughts[5] })
    .getByRole("button", { name: "Edit connection" })
    .click();
  await click("Inspired");
  await shot("label");
  await click("Save connection");
  await saved();
  assert.equal((await map()).links.find((c) => c.target === ids[5]).label, "Inspired");
  await click("Edit connection Inspired");
  await click("Remove connection");
  await saved();
  assert.equal((await map()).links.length, 4);
  await click("Undo map change");
  await saved();
  assert.equal((await map()).links.length, 5);
  await click("Redo map change");
  await saved();
  assert.equal((await map()).links.length, 4);
  await click("Undo map change");
  await saved();
  await click("Clear selection");
  await shot("connected");
  await enter();
  assert.equal((await map()).links.length, 5);
  assert.equal(await node(3).getAttribute("data-central"), "true");
  await node(3)
    .getByRole("button", { name: /^Related thoughts/ })
    .click();
  await shot("related");
  await page.locator(".mm-relation").filter({ hasText: thoughts[4] }).locator("button").first().click();
  assert.equal(await node(4).getAttribute("data-selected"), "true");
  const prev = await line(4, 5).getAttribute("d");
  await stage.focus();
  lose();
  await page.keyboard.press("ArrowLeft");
  await click("Retry");
  await saved();
  assert.notEqual(await line(4, 5).getAttribute("d"), prev);
  assert.equal((await map()).items.find((i) => i.id === ids[4]).place.x, 1064);
  await page.context().setOffline(true);
  await stage.focus();
  await page.keyboard.press("ArrowRight");
  await page
    .locator(".mm-status")
    .getByText(/Offline/)
    .waitFor();
  await page.context().setOffline(false);
  await saved();
  assert.equal((await map()).items.find((i) => i.id === ids[4]).place.x, 1084);
  const cd = await page.context().newCDPSession(page);
  const touch = (type, points) =>
    cd.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const b = await node(4).boundingBox();
  await touch("touchStart", [[b.x + 74, b.y + 80]]);
  await touch("touchMove", [[b.x + 104, b.y + 102]]);
  await touch("touchEnd", []);
  await saved();
  assert.equal((await map()).items.find((i) => i.id === ids[4]).place.x, 1114);
  await click("Fit all");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await click("Fit all");
  await shot("phone");
  await click("Find thought");
  await page.getByLabel("Search thoughts").fill("apple");
  await page.locator(".mm-results button").first().click();
  await node(2)
    .getByRole("button", { name: /^Related thoughts/ })
    .click();
  await shot("phone-related");
  await accessibility("dialog[open]");
  await click("Close");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await click("Fit all");
  await page.getByLabel("Project", { exact: true }).selectOption("");
  await saved();
  assert.equal(await page.locator("[data-link]").count(), 0);
  await page.getByLabel("Project", { exact: true }).selectOption(project);
  await saved();
  assert.equal(await page.locator("[data-link]").count(), 5);
  const remote = await map();
  await rpc(
    "save_idea_map",
    owner,
    project,
    project,
    remote.revision,
    uuid(),
    "[]",
    JSON.stringify([{ source: ids[4], target: ids[5], label: "Another tab" }]),
  );
  await pick(3);
  await click("Central theme");
  await button("Discard & reload").waitFor();
  page.once("dialog", (d) => d.accept());
  await click("Discard & reload");
  await saved();
  assert.equal(await node(3).getAttribute("data-central"), "true");
  assert.equal((await map()).links.find((c) => c.target === ids[5]).label, "Another tab");
  await click("Edit connection Another tab");
  await rpc(
    "save_idea_map",
    owner,
    project,
    project,
    (await map()).revision,
    uuid(),
    "[]",
    JSON.stringify([{ source: ids[4], target: ids[5], label: "Changed again" }]),
  );
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.getByText(/This connection changed/).waitFor();
  assert(await button("Save connection").isDisabled());
  await click("Close");
  assert.deepEqual(await originals(), before);
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    localStorage.setItem("uno-writing-language", "es");
    localStorage.setItem("uno-writing-theme", "dark");
  });
  await page.reload();
  await click("Mapa mental");
  await page.getByText("Guardado", { exact: true }).waitFor();
  await click("Ajustar todo");
  await shot("tablet");
  await accessibility(".mind-map");
  await page.evaluate(() => {
    localStorage.setItem("uno-writing-language", "en");
    localStorage.setItem("uno-writing-theme", "light");
  });
  assert(!logs.some((l) => l.method === "PUT" && l.key !== "/workspace/ideas/map/save"));
  console.log(
    "PASS map central theme, links, labels, delete, undo, drag, keyboard, touch, phone, neighbors, branch expansion, recovery, conflicts, scope, reload and unchanged manuscripts, canvas, timeline and storyboard",
  );

  if (process.env.IDEA_MAP_SCALE) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    let n = 6;
    for (const count of [25, 100, 250, 500]) {
      await db.query(
        "select workspace_save_idea($1,gen_random_uuid(),0,gen_random_uuid(),'Travel memory '||v,false,array[$2::uuid]) from generate_series($3::int,$4::int) v",
        [owner, project, n + 1, count],
      );
      const m = await map();
      const sequence = m.items
        .filter((i) => i.body.startsWith("Travel memory"))
        .sort((a, b) => a.body.localeCompare(b.body, "en", { numeric: true }));
      const edges = sequence
        .slice(n - 6)
        .map((item, j) => ({ source: sequence[n - 7 + j]?.id || ids[5], target: item.id, label: "Next" }));
      await rpc("save_idea_map", owner, project, project, m.revision, uuid(), "[]", JSON.stringify(edges));
      n = count;
      await page.goto(path);
      await button("Mind Map").waitFor();
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Mind Map")
            ?.disabled,
      );
      const start = Date.now();
      await click("Mind Map");
      await saved();
      await page.getByText(count + " thoughts · " + (count - 1) + " connections").waitFor();
      const open = Date.now() - start;
      await click("Fit all");
      await page.waitForFunction(
        (n) => document.querySelectorAll(".mind-map [data-card]").length === n,
        count,
      );
      assert.equal(await page.locator("[data-link]").count(), count - 1);
      const fit = Date.now() - start - open;
      await click("Find thought");
      const search = Date.now();
      await page.getByLabel("Search thoughts").fill("grandmother");
      await page.waitForFunction(() => document.querySelectorAll(".mm-results button").length === 1);
      console.log(
        "Map",
        count,
        "cards",
        count - 1,
        "links, ms to open / fit / filter",
        open,
        fit,
        Date.now() - search,
      );
      await page.locator(".mm-results button").first().click();
    }
  }
};
