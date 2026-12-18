const assert = require("node:assert/strict");
module.exports = async ({
  page,
  origin,
  project,
  db,
  id,
  secondDoc,
  button,
  logs,
  sleep,
  shot,
  accessibility,
  lose,
}) => {
  const thoughts = [
    "The kitchen clock was always seven minutes fast.",
    "Grandma kept ticket stubs in a blue tin.",
    "A road atlas, folded at the county line.",
    "What did I think leaving would solve?",
    "The last supper on the porch.",
    "My father’s leather suitcase still had its tags.",
    "The morning train was late. I had time to change my mind.",
    "A stranger helped me find my platform.",
    "I watched the river disappear behind the warehouses.",
    "The train conductor knew my hometown.",
    "An envelope I was afraid to open.",
    "The window reflected my mother’s face in mine.",
    "Rain on the roof of the first place I rented.",
    "I called home from the corner store.",
    "The neighbor who left bread outside my door.",
    "I learned the bus routes by heart.",
    "What did I carry with me without knowing?",
    "The station had been painted a different shade of blue.",
    "I finally understood the map in the kitchen.",
    "What would I tell the person on that platform?",
  ];
  const path = origin + "/ideas?view=studio&project=" + project;
  const click = (name, root) => button(name, root).click();
  const saved = () =>
    page.waitForFunction(() => document.querySelector(".sb-state")?.textContent === "Saved");
  const canvas = () =>
    page.waitForFunction(() => document.querySelector(".ic-status")?.textContent === "Saved");
  const story = async () => {
    await canvas();
    await click("Storyboard");
    await saved();
  };
  const before = async () => (await db.query("select id,body,revision from writing_ideas order by id")).rows;
  const positions = async () =>
    (await db.query("select * from writing_idea_positions order by idea_id")).rows;
  const docs = async () => (await db.query("select * from writing_documents order by id")).rows;
  const originals = await docs();
  await page.goto(path);
  await canvas();
  for (const [i, text] of thoughts.entries()) {
    await click("Capture thought");
    await page.getByLabel("New thought", { exact: true }).fill(text);
    await click("Capture Thought");
    await page.getByText(i + 1 + " thoughts", { exact: true }).waitFor({ state: "attached" });
    await canvas();
  }
  const written = await before(),
    layout = await positions();
  assert.equal(written.length, 20);
  await story();
  const lane = (n) => page.locator(".sb-lane").nth(n),
    note = (i) => page.locator("[data-note]").filter({ hasText: thoughts[i] });
  const count = async (n, total) => assert.equal(await lane(n).locator("[data-note]").count(), total);
  const options = (n) => click("Column options", lane(n));
  const rename = async (n, name, doc) => {
    await options(n);
    await page.getByLabel("Column name").fill(name);
    if (doc) await page.getByLabel("Chapter document").selectOption(doc);
    await click("Save column");
    await saved();
  };
  await count(0, 20);
  await rename(0, "Loose threads");
  await rename(1, "Before leaving", id);
  await rename(2, "The journey", secondDoc);
  await rename(3, "Coming home");
  await click("Add column");
  await page.getByLabel("Column name").fill("Questions");
  await click("Save column");
  await saved();
  await options(4);
  await click("Move left");
  await saved();
  await click("Collapse column", lane(3));
  await saved();
  await click("Expand column", lane(3));
  await saved();
  page.once("dialog", (d) => d.accept());
  await options(3);
  await click("Remove column");
  await saved();
  await note(0).dragTo(lane(1).locator(".sb-empty"));
  await saved();
  await count(1, 1);
  const move = async (indices, name) => {
    for (const i of indices)
      await note(i)
        .getByRole("button", { name: /Select thought/ })
        .click();
    await page.getByLabel("Move selected to").selectOption({ label: name });
    await saved();
  };
  await move([1, 2, 3, 4], "Before leaving");
  await move([5, 6, 7, 8, 9, 10, 11], "The journey");
  await move([12, 13, 14, 15, 16, 17], "Coming home");
  await count(0, 2);
  await count(1, 5);
  await count(2, 7);
  await count(3, 6);
  await note(5).dragTo(note(1), { targetPosition: { x: 30, y: 6 } });
  await saved();
  await count(1, 6);
  assert((await lane(1).locator("article").nth(1).innerText()).includes(thoughts[5]));
  await note(5).dragTo(note(0), { targetPosition: { x: 30, y: 6 } });
  await saved();
  assert((await lane(1).locator("article").first().innerText()).includes(thoughts[5]));
  await click("Card options", note(5));
  await click("Move down");
  await saved();
  await click("Card options", note(18));
  await page.getByLabel("Before sunrise", { exact: true }).check();
  await page.getByLabel("On the road", { exact: true }).check();
  await click("Save links");
  await saved();
  lose();
  await click("Pin thought", note(6));
  await click("Retry");
  await saved();
  await page.context().setOffline(true);
  await click("Pin thought", note(2));
  await button("Retry").waitFor();
  await page.context().setOffline(false);
  await saved();
  await page.reload();
  await story();
  await count(1, 6);
  for (const i of [6, 2])
    assert.equal(await button("Pin thought", note(i)).getAttribute("aria-pressed"), "true");
  await shot("storyboard");
  await accessibility(".storyboard");
  await options(1);
  await click("Select column cards");
  await click("Create outline");
  assert.equal(await page.locator(".sb-preview p").count(), 6);
  await click("Close");
  assert.deepEqual(await docs(), originals);
  await click("Create outline");
  await page.getByLabel("Outline title").fill("Memoir · The departure");
  await shot("outline");
  await click("Create new document");
  await page.getByText("Your outline is saved as a new document.").waitFor();
  const all = await docs();
  assert.equal(all.length, 3);
  assert.deepEqual(
    all.filter((d) => [id, secondDoc].includes(d.id)),
    originals,
  );
  const outline = all.find((d) => d.title === "Memoir · The departure");
  assert.equal(outline.ai_allowed, false);
  assert.equal(outline.content.content[0].type, "heading");
  assert.deepEqual(
    outline.content.content.slice(1).map((node) => node.content[0].text),
    [0, 5, 1, 2, 3, 4].map((i) => thoughts[i]),
  );
  await click("Close");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("phone");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const key of [id, secondDoc, outline.id]) {
    await page.goto(origin + "/editor?document=" + key);
    const editor = page.locator(".tiptap[contenteditable=true]").first();
    await editor.waitFor();
    if (key === outline.id) {
      await editor.getByText("Before leaving", { exact: true }).waitFor();
      break;
    }
    await click("Open ideas");
    const linked = page.locator(".ms-ideas details").first();
    await linked.getByText(thoughts[18], { exact: true }).waitFor();
    assert.equal(await linked.locator("p").count(), 7);
    assert.equal(await linked.getByText(thoughts[key === id ? 0 : 6], { exact: true }).count(), 1);
    assert.equal(await linked.getByText(thoughts[key === id ? 6 : 0], { exact: true }).count(), 0);
    await page.getByText("Pinned ideas · 2").click();
    await shot(key === id ? "manuscript" : "journey");
    await click("Close ideas");
  }
  await page.goto(path);
  await story();
  await count(1, 6);
  assert.deepEqual(await before(), written);
  assert.deepEqual(await positions(), layout);
  assert.equal(logs.filter((x) => x.key === "/workspace/activity" && x.method !== "GET").length, 0);
  // New captures must not silently join the new first chapter or its document.
  await options(0);
  await click("Move right");
  await saved();
  await click("Back to canvas");
  await canvas();
  await click("Capture thought");
  await page.getByLabel("New thought", { exact: true }).fill("A new memory without a chapter.");
  await click("Capture Thought");
  await page.getByText("21 thoughts", { exact: true }).waitFor({ state: "attached" });
  await story();
  await lane(1).getByText("A new memory without a chapter.").waitFor();
  await count(0, 6);
  await lane(1).getByText("A new memory without a chapter.").click();
  await page.getByLabel("Thought", { exact: true }).fill("An unassigned memory, revised.");
  await click("Done");
  await lane(1).getByText("An unassigned memory, revised.").waitFor();
  await saved();
  console.log("PASS unassigned lane after reorder and edits from Storyboard");
  console.log(
    "PASS 20 memoir thoughts, drag between chapters and reorder, multi-select, column lifecycle, pin retry, offline reconnect, direct + inherited links in 2 manuscripts, preview cancel, outline saved and reopened, intact cards and canvas",
  );
};
