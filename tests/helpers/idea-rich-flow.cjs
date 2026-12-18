// Real browser, MediaRecorder and PostgreSQL RPCs. Local HTTP and private object store adapters.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
module.exports = async ({ page, origin, db, owner, id, project, button, shot, accessibility, logs }) => {
  const call = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") v",
        args,
      )
    ).rows[0].v;
  let searches = 0;
  const files = new Map();
  let lost = !process.env.IDEA_RICH_DEMO;
  let offlineDetails = lost;
  const demo = async (ms = 1000) => {
    if (process.env.IDEA_RICH_DEMO) await page.waitForTimeout(ms);
  };
  const count = async () => (await db.query("select count(*)::int n from writing_ideas")).rows[0].n;
  await page.route("**/api/workspace/projects/resources**", (route) =>
    route.fulfill({
      json: route.request().url().endsWith("preview")
        ? { id, text: "The train pulled into town before sunrise." }
        : [{ resource_kind: "document", id, title: "Before sunrise" }],
    }),
  );
  await page.route("**/api/workspace/ideas/**", async (route) => {
    const req = route.request();
    const [path, idea, asset] = new URL(req.url()).pathname.split("/ideas/")[1].split("/");
    if (!["search", "extras", "batch", "details", "assets", "files"].includes(path)) return route.fallback();
    const b = path === "files" ? {} : req.postDataJSON();
    if (path !== "files") assert.equal(b.expected_user_id, owner);
    let json;
    if (path === "search") searches++;
    if (path === "search")
      json = await call(
        "search_thoughts",
        owner,
        b.search || "",
        !!b.archived,
        !!b.inbox,
        b.project_id,
        b.before,
        b.before_id,
        b.filters || {},
      );
    if (path === "extras") json = await call("idea_extras", owner, idea);
    if (path === "batch") {
      json = await call("capture_batch", owner, b.project_id, JSON.stringify(b.cards));
      if (lost) {
        lost = false;
        return route.abort();
      }
    }
    if (path === "details" && offlineDetails) {
      offlineDetails = false;
      return route.abort();
    }
    if (path === "details") json = await call("save_idea_details", owner, idea, b.revision, b.mutation_id, b);
    if (path === "assets")
      json = await call("attach_idea", owner, idea, asset, b.kind === "link" ? { ...b, name: b.url } : b);
    if (path === "files") {
      assert.equal(req.method(), "POST");
      assert.equal(req.headers().origin, origin);
      const form = await new Response(req.postDataBuffer(), {
        headers: { "Content-Type": req.headers()["content-type"] },
      }).formData();
      assert.equal(form.get("expected_user_id"), owner);
      if (req.url().endsWith("/download")) return route.fulfill(files.get(asset));
      const file = form.get("file");
      const body = Buffer.from(await file.arrayBuffer());
      const audio = file.type.startsWith("audio/");
      if (audio) assert(body.includes("A_OPUS"));
      else assert(body.equals(image));
      files.set(asset, { contentType: file.type.split(";")[0], body });
      json = await call("attach_idea", owner, idea, asset, {
        kind: audio ? "audio" : "image",
        digest: createHash("sha256").update(body).digest("hex"),
        name: file.name,
      });
    }
    return route.fulfill({ json });
  });
  const label = (name) => page.getByLabel(name, { exact: true });
  const cards = page.locator(".uw-thought-card");
  const first = cards.filter({ hasText: "station clock" });
  const details = page.locator(".rich-extras");
  const action = (name) => button(name, details);
  const edit = async () => {
    await button("Edit", first).click();
    await details.locator("summary").click();
    await label("Idea title").waitFor();
  };
  await page.goto(origin + "/library?view=ideas");
  await button("Brain Dump").click();
  const sentences = [
    "The station clock was seven minutes fast.",
    "Why did we always take the early train?",
    "The smell of coffee on the platform.",
  ];
  const input = label("Brain Dump text");
  await input.fill(sentences.join("\n\n"));
  await button("Preview cards").click();
  assert.equal(await page.locator(".rich-dump li").count(), 1);
  await label("Card boundaries").selectOption("manual");
  await input.fill(sentences.join("\n---\n"));
  await button("Preview cards").click();
  assert.equal(await page.locator(".rich-dump li").count(), 3);
  await input.fill(sentences.join("\n\n"));
  await label("Card boundaries").selectOption("paragraphs");
  await label("Save to").selectOption(project);
  await demo();
  await button("Preview cards").click();
  assert.deepEqual(await page.locator(".rich-dump li").allTextContents(), sentences);
  assert.equal(await count(), 0);
  await page.locator(".rich-dump").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot("batch");
  await demo(1800);
  await button("Confirm capture · 3").click();
  if (!process.env.IDEA_RICH_DEMO) {
    await button("Retry batch").waitFor();
    assert.equal(await count(), 3);
    await page.reload();
    await button("Retry batch").click();
  }
  await cards.nth(2).waitFor();
  assert.equal(await count(), 3);
  await demo();
  await edit();
  await label("Idea title").fill("Seven minutes early");
  await label("Category").fill("Memory");
  await label("Tags, separated by commas").fill("family, travel");
  await label("Location").fill("Union Station");
  await label("Notes").fill("Ask my sister who first noticed the clock.");
  if (!process.env.IDEA_RICH_DEMO) {
    await details.getByText("Details pending.").waitFor();
    await action("Retry").click();
  }
  await details.getByText("Details saved").waitFor();
  await demo();
  await action("Web link").click();
  await label("https://").fill("javascript:alert(1)");
  assert(await action("Attach link").isDisabled());
  await label("https://").fill("https://www.amtrak.com/");
  await action("Attach link").click();
  await details.getByRole("link").waitFor();
  await action("Hide attachment").click();
  await action("Restore attachment").click();
  await action("Hide attachment").waitFor();
  await action("Library").click();
  await label("Library reference").selectOption("document:" + id);
  await action("Attach reference").click();
  await action("Open").click();
  await details.getByText("The train pulled into town before sunrise.").waitFor();
  await details.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await shot("details");
  await demo();
  await action("File").click();
  const image = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "../../frontend/src/assets/studio/covers/mountain-sunrise.webp"),
  );
  await label("Choose file").setInputFiles({ name: "Sunrise.webp", mimeType: "image/webp", buffer: image });
  await action("Attach file").click();
  await action("Open").click();
  await details.locator("img").waitFor();
  assert.equal(await details.getByText("Download", { exact: true }).getAttribute("download"), "Sunrise.webp");
  await page.waitForFunction(() => document.querySelector(".rich-item img")?.naturalWidth > 0);
  await details.locator("img").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot("image");
  await demo();
  // Exercise the opt-in and final-result handling even on CI without
  // installed speech packs. The review video uses the unmodified browser.
  if (!process.env.IDEA_RICH_DEMO)
    await page.evaluate(() => {
      window.SpeechRecognition = class {
        static async available(options) {
          return options.processLocally ? "available" : "unavailable";
        }
        get processLocally() {
          return this.local;
        }
        set processLocally(value) {
          this.local = value;
        }
        start() {
          if (!this.local) throw Error("Expected local-only speech recognition");
        }
        stop() {
          setTimeout(() => {
            this.onresult({
              resultIndex: 0,
              results: [{ isFinal: true, 0: { transcript: "Local speech fixture." } }],
            });
            this.onend();
          }, 30);
        }
      };
    });
  await action("Voice").click();
  if (!process.env.IDEA_RICH_DEMO) {
    const opt = label("Transcribe on this device while recording");
    assert(!(await opt.isChecked()));
    await opt.check();
  }
  await action("Record voice note").click();
  await action("Stop recording").waitFor();
  await page.waitForTimeout(1000);
  await action("Stop recording").click();
  await action("Attach recording").waitFor();
  assert.equal(files.size, 1);
  if (!process.env.IDEA_RICH_DEMO) {
    assert(!(await label("Notes").inputValue()).includes("Local speech fixture."));
    await action("Copy transcript to notes").click();
    assert((await label("Notes").inputValue()).endsWith("Local speech fixture."));
    await details.getByText("Details saved").waitFor();
  }
  await demo();
  await page.reload();
  await edit();
  assert.equal(await label("Idea title").inputValue(), "Seven minutes early");
  await action("Voice").click();
  await action("Attach recording").click();
  await details.getByText(/^Voice-/).waitFor();
  assert.equal(files.size, 2);
  await details
    .locator(".rich-item")
    .filter({ hasText: /Voice-/ })
    .getByText("Open", { exact: true })
    .click();
  await page.waitForFunction(() => document.querySelector(".rich-item audio")?.readyState >= 2);
  await details.locator("audio").evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot("voice");
  await demo();
  await accessibility(".uw-thoughts");
  await label("Related people").fill("My sister");
  await button("Done").click();
  await page.waitForTimeout(900);
  assert.equal((await db.query("select people from writing_idea_details")).rows[0].people, "My sister");
  await page.reload();
  await page.getByText("More filters", { exact: true }).click();
  await label("Tag").fill("travel");
  await label("Attachment type").selectOption("audio");
  await cards.nth(1).waitFor({ state: "detached" });
  await first.waitFor();
  assert.equal(await cards.count(), 1);
  await shot("filters");
  await page.setViewportSize({ width: 390, height: 844 });
  await first.evaluate((e) => e.scrollIntoView({ block: "end" }));
  await shot("phone");
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await accessibility(".uw-thoughts");
  await button("Clear filters").click();
  await cards.nth(2).waitFor();
  // Simulate a separate signed-in client saving while this tab stays visible.
  const baseline = searches;
  await call(
    "capture_batch",
    owner,
    null,
    JSON.stringify([{ id: crypto.randomUUID(), body: "A thought from another device." }]),
  );
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) window.dispatchEvent(new Event("focus"));
  });
  await cards.filter({ hasText: "A thought from another device." }).waitFor();
  assert.equal(searches, baseline + 1);
  console.log("PASS remote capture appeared after focus with one refresh");
  assert(!logs.some((x) => x.key.includes("activity") && x.method !== "GET"));
  assert.equal(
    Number((await db.query("select revision from writing_documents where id=$1", [id])).rows[0].revision),
    1,
  );
  console.log(
    "Rich capture passed. Three preview modes, confirmed batch, metadata, private references, file preview, voice recovery, filters, desktop/mobile axe and unchanged manuscript.",
  );
};
