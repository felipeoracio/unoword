// Built web app + temporary PostgreSQL. Auth, existing workspace and HTTP
// transport are fixtures. The released extension is optional (Chrome for Testing).
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { fixture, owner, other, project, second } = require("./helpers/idea-postgres.cjs");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timestamp = () => new Date().toISOString();
(async () => {
  const server = await require("./helpers/production-fixture-server.cjs").start();
  const db = await fixture(!!process.env.IDEA_RICH);
  const ext = path.resolve(__dirname, "../extension"),
    tracking = !!process.env.IDEA_EXTENSION;
  const ctx = await chromium.launchPersistentContext("", {
    ...(process.env.IDEA_VIDEO
      ? { recordVideo: { dir: process.env.IDEA_VIDEO, size: { width: 1440, height: 1000 } } }
      : {}),
    executablePath: process.env.CHROMIUM_EXECUTABLE,
    headless: true,
    hasTouch: !!process.env.IDEA_CANVAS || !!process.env.IDEA_MAP,
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: tracking ? "allow" : "block",
    args: [
      "--no-sandbox",
      ...(process.env.IDEA_RICH
        ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
        : []),
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ...(tracking ? ["--disable-extensions-except=" + ext, "--load-extension=" + ext] : []),
    ],
  });
  ctx.setDefaultTimeout(7000);
  const origin = server.origin;
  let user = owner,
    lost = false,
    delay = false,
    loads = 0;
  const logs = [],
    errors = [];
  const id = crypto.randomUUID();
  const text = "The train pulled into town before sunrise.";
  const doc = {
    id,
    user_id: owner,
    title: "Before sunrise",
    content: {
      type: "doc",
      content: Array.from({ length: 48 }, () => ({ type: "paragraph", content: [{ type: "text", text }] })),
    },
    plain_text: Array(48).fill(text).join("\n"),
    status: "active",
    completion_status: "draft",
    folder_id: null,
    favorite: false,
    ai_allowed: false,
    revision: 1,
    mutation_id: crypto.randomUUID(),
    created_at: timestamp(),
    updated_at: timestamp(),
  };
  const story = !!process.env.IDEA_STORY || !!process.env.IDEA_CLARITY;
  // This entire fixture shares a transaction. Simulate a distinct creation time per request.
  if (story)
    await db.query(
      "reset role;alter table writing_ideas alter column created_at set default clock_timestamp();set local role authenticated",
    );
  const docSave = async (id, body) =>
    (
      await db.query("select workspace_save_document($1,$2,$3,$4) saved", [
        id,
        body.revision,
        body.mutation_id,
        {
          status: "active",
          favorite: false,
          ai_allowed: false,
          ...body,
          plain_text:
            body.plain_text ??
            body.content.content.map((n) => n.content?.map((t) => t.text ?? "\n").join("") || "").join("\n"),
        },
      ])
    ).rows[0].saved;
  await docSave(id, { ...doc, revision: 0 });
  const secondDoc = crypto.randomUUID();
  if (story)
    await docSave(secondDoc, { ...doc, revision: 0, title: "On the road", mutation_id: crypto.randomUUID() });
  const projects = require("./helpers/project-fixture.cjs").projectsFixture(
    () => user,
    () => [doc],
  );
  projects("/workspace/projects/" + project, "PUT", {
    name: "Memoir",
    description: "",
    revision: 0,
    status: "in_progress",
    mutation_id: crypto.randomUUID(),
  });
  let chain = Promise.resolve();
  await ctx.route(origin + "/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.protocol === "chrome-extension:") return route.continue();
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const key = url.pathname.slice(4),
      method = request.method(),
      body = request.postDataJSON() || {};
    logs.push({ key, method });
    let value = {},
      status = 200;
    if (key === "/auth/me") value = { id: user, ai_access: true, email: "test@example.invalid", plan: "pro" };
    else if (key === "/product") value = { name: "UnoWord", plans: [], features: [] };
    else if (key.startsWith("/workspace/ideas/")) {
      if (body.expected_user_id !== user)
        return route.fulfill({ status: 409, json: { detail: "account_changed" } });
      if (key.includes("/ideas/read/")) {
        const result = await db.query(
          "select i.*,array(select project_id from writing_idea_projects l where l.idea_id=i.id) project_ids from writing_ideas i where id=$1 and user_id=$2",
          [key.split("/").pop(), user],
        );
        return route.fulfill({ json: result.rows[0] });
      }
      const canvas = key.endsWith("/canvas"),
        layout = key.endsWith("/canvas/save");
      const storyCall = {
        "/workspace/ideas/map": ["idea_map", [user, body.project_id, body.board_id]],
        "/workspace/ideas/map/save": [
          "save_idea_map",
          [
            user,
            body.project_id,
            body.board_id,
            body.revision,
            body.mutation_id,
            JSON.stringify(body.nodes),
            JSON.stringify(body.links),
          ],
        ],
        "/workspace/ideas/timeline": ["idea_timeline", [user, body.project_id, body.board_id]],
        "/workspace/ideas/timeline/save": [
          "save_idea_event",
          [
            user,
            body.idea_id,
            body.revision,
            body.mutation_id,
            body.starts_on,
            body.ends_on,
            body.approximate,
            body.theme,
          ],
        ],
        "/workspace/ideas/storyboard": ["storyboard", [user, body.project_id, body.board_id]],
        "/workspace/ideas/storyboard/save": [
          "save_storyboard",
          [
            user,
            body.project_id,
            body.board_id,
            body.revision,
            body.mutation_id,
            JSON.stringify(body.columns),
          ],
        ],
        "/workspace/ideas/storyboard/mark": [
          "mark_idea",
          [user, body.idea_id, body.revision, body.mutation_id, body.pinned, body.documents],
        ],
        "/workspace/ideas/manuscript": ["manuscript_ideas", [user, body.document_id]],
      }[key];
      const search = key.endsWith("/search") || canvas || (storyCall && method === "POST");
      const input = storyCall
        ? storyCall[1]
        : canvas
          ? [user, body.project_id, body.board_id]
          : layout
            ? [
                user,
                body.project_id,
                body.board_id,
                body.revision,
                body.mutation_id,
                body.name,
                JSON.stringify(body.groups),
                JSON.stringify(body.changes),
              ]
            : search
              ? [user, body.search, body.archived, body.inbox, body.project_id, body.before, body.before_id]
              : [
                  user,
                  key.split("/").pop(),
                  body.revision,
                  body.mutation_id,
                  body.body,
                  body.archived,
                  body.project_ids,
                ];
      const run = chain.then(async () => {
        await db.query("savepoint http");
        try {
          await db.query("select set_config('test.uid',$1,true)", [input[0]]);
          const res = await db.query(
            "select workspace_" +
              (storyCall
                ? storyCall[0]
                : canvas
                  ? "idea_canvas"
                  : layout
                    ? "save_canvas"
                    : search
                      ? "find_ideas"
                      : "save_idea") +
              "(" +
              input.map((_, i) => "$" + (i + 1)).join(",") +
              ") as value",
            input,
          );
          value = res.rows[0].value;
        } catch (e) {
          await db.query("rollback to http");
          if (!e.message.includes("revision_conflict")) errors.push(e.message);
          status = 409;
          value = { detail: "idea_revision_conflict" };
        }
        await db.query("release savepoint http");
      });
      chain = run.catch(() => {});
      await run;
      if (!search && lost) {
        lost = false;
        return route.abort();
      }
      if (!search && delay) {
        delay = false;
        await sleep(1300);
      }
      if (search) loads++;
    } else if (key.startsWith("/workspace/projects")) value = projects(key, method, body).value;
    else if (story && key === "/workspace/documents")
      value = (await db.query("select * from writing_documents where user_id=$1", [user])).rows;
    else if (story && key.startsWith("/workspace/documents/")) {
      const resource = key.split("/").pop();
      value =
        method === "PUT"
          ? await docSave(resource, body)
          : (await db.query("select * from writing_documents where id=$1", [resource])).rows[0];
    } else if (key === "/workspace/documents") value = [doc];
    else if (key === "/workspace/documents/" + id) {
      if (method === "PUT") Object.assign(doc, body, { revision: doc.revision + 1, updated_at: timestamp() });
      value = doc;
    } else if (key === "/workspace/config")
      value = { daily_goal: 500, max_document_chars: 200000, max_upload_bytes: 5242880, ai_batch_size: 3 };
    else if (
      ["/workspace/folders", "/workspace/sources", "/workspace/activity", "/ai/onboarding"].includes(key)
    )
      value = [];
    else if (key === "/onboarding")
      value = {
        version: 1,
        status: "completed",
        current_step: "done",
        completed_actions: {},
        skipped_steps: [],
        words: 0,
      };
    else if (key === "/progress/preferences")
      value = {
        user_id: user,
        revision: 1,
        daily_goal: 500,
        timezone: "UTC",
        language: "en",
        themes: ["nature"],
      };
    else if (key === "/progress/summary")
      value = {
        user_id: user,
        reportingDate: timestamp().slice(0, 10),
        dailyWordCount: 10,
        lifetimeWordCount: 100,
        dailyGoal: 500,
        sessions: [],
      };
    else if (key === "/ai/profile")
      value = {
        user_id: user,
        primary_topics: [],
        favorite_subjects: [],
        current_projects: [],
        avoid_topics: [],
        ai_preferences: {},
      };
    await route.fulfill({ status, json: value });
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const output = process.env.IDEA_SCREENSHOTS;
  async function accessibility(selector) {
    if (!process.env.AXE_SCRIPT) return;
    await page.addScriptTag({ path: process.env.AXE_SCRIPT });
    const failures = await page.evaluate(
      async (selector) =>
        (
          await window.axe.run(document.querySelector(selector), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      selector,
    );
    assert.deepEqual(failures, []);
  }
  async function shot(name) {
    if (output) {
      await sleep(320);
      fs.mkdirSync(output, { recursive: true });
      await page.screenshot({ path: path.join(output, name + ".png") });
    }
  }
  const button = (name, root = page) => root.getByRole("button", { name, exact: true });
  const capture = async (body) => {
    await page.getByLabel("New thought", { exact: true }).fill(body);
    await button("Capture Thought").click();
  };
  const cards = page.locator(".uw-thought-card");
  const field = page.getByLabel("Thought", { exact: true });
  const filter = page.getByLabel("Filter thoughts");
  const selector = page.getByRole("combobox", { name: "Save to", exact: true });
  const confirmed = () => page.locator(".uw-thought-status").getByText("Saved", { exact: true }).waitFor();
  const first = "The old station clock\nwas seven minutes fast.";
  const card = cards.filter({ hasText: "station clock" });
  let message;
  try {
    if (tracking) {
      const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
      const popup = await ctx.newPage();
      await popup.goto(
        new URL(worker.url()).origin.replace("null", "chrome-extension://" + new URL(worker.url()).host) +
          "/popup/popup.html",
      );
      message = (type) => popup.evaluate((type) => chrome.runtime.sendMessage({ type }), type);
      assert.equal((await message("START_SESSION")).payload.active, true);
    }
    if (process.env.IDEA_RICH) {
      await require("./helpers/idea-rich-flow.cjs")({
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
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (process.env.IDEA_CLARITY) {
      await require("./helpers/idea-clarity-flow.cjs")({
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
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (process.env.IDEA_MAP) {
      await require("./helpers/idea-map-flow.cjs")({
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
        lose: () => {
          lost = true;
        },
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (process.env.IDEA_TIMELINE) {
      await require("./helpers/idea-timeline-flow.cjs")({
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
        lose: () => {
          lost = true;
        },
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (story) {
      await require("./helpers/idea-storyboard-flow.cjs")({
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
        lose: () => {
          lost = true;
        },
      });
      assert.deepEqual(errors, []);
      return;
    }
    if (process.env.IDEA_CANVAS) {
      await require("./helpers/idea-canvas-flow.cjs")({
        page,
        origin,
        owner,
        db,
        button,
        logs,
        sleep,
        shot,
        accessibility,
        lose: () => {
          lost = true;
        },
      });
      assert.deepEqual(errors, []);
      return;
    }
    await page.goto(origin + "/ideas");
    await page.getByRole("link", { name: "Idea Studio" }).click();
    await button("List view").click();
    await page.getByLabel("New thought", { exact: true }).waitFor();
    const start = Date.now();
    await capture(first);
    await card.waitFor();
    console.log("First capture through visible card, local ms", Date.now() - start);
    await capture("Why did we always leave before dawn?");
    await confirmed();
    await capture("The conductor knew everyone by name.");
    await confirmed();
    await page.waitForFunction(() => document.querySelectorAll(".uw-thought-card").length === 3);
    assert.ok(
      await page
        .locator("textarea")
        .first()
        .evaluate((el) => el.matches(":focus")),
    );
    await button("Edit", card).click();
    await field.fill(first + "\nI checked my watch twice.");
    await page.getByLabel("Memoir", { exact: true }).check();
    await page.getByLabel("Essays", { exact: true }).check();
    await button("Done").click();
    await confirmed();
    await card.getByText("Essays").waitFor();
    await shot("studio");
    await accessibility(".uw-thoughts");
    await page.reload();
    await card.getByText("Memoir").waitFor();
    assert.equal(await card.locator("p").textContent(), first + "\nI checked my watch twice.");
    await filter.selectOption("inbox");
    await cards.nth(1).waitFor();
    await card.waitFor({ state: "hidden" });
    assert.equal(await cards.count(), 2);
    await filter.selectOption(second);
    await card.waitFor();
    assert.equal(await cards.count(), 1);
    await button("Archive", card).click();
    await card.waitFor({ state: "hidden" });
    await filter.selectOption("archive");
    await button("Restore", card).click();
    await card.waitFor({ state: "hidden" });
    await page.goto(origin + "/library?view=ideas");
    await card.waitFor();
    const search = page.getByRole("searchbox", { name: "Search thoughts or projects" });
    await search.pressSequentially("station clock", { delay: 15 });
    await page.waitForFunction(() => document.querySelectorAll(".uw-thought-card").length === 1);
    await button("Edit", card).click();
    await page.getByLabel("Memoir", { exact: true }).uncheck();
    await page.getByLabel("Essays", { exact: true }).uncheck();
    await button("Done").click();
    await card.getByText("Inbox").waitFor();
    assert.equal(
      logs.some(
        (l) =>
          l.key.startsWith("/workspace/activity") ||
          l.key.startsWith("/workspace/documents") ||
          l.key.startsWith("/ai/"),
      ),
      false,
    );
    if (tracking) {
      await sleep(500);
      const state = (await message("GET_STATE")).payload;
      assert.equal(state.active, true);
      assert.equal(state.totalWords, 0);
      console.log("PASS real extension session credited zero brainstorming words");
    }
    await page.goto(origin + "/library?view=projects");
    await button("Memoir").click();
    await button("Open Idea Studio").click();
    await button("List view").click();
    await page.locator("option", { hasText: "Memoir" }).first().waitFor({ state: "attached" });
    assert.equal(await selector.inputValue(), project);
    lost = true;
    await capture("Listen to the whistle.");
    await page
      .getByText(/Save failed/)
      .first()
      .waitFor();
    await page.reload();
    await cards.filter({ hasText: "whistle" }).waitFor();
    await sleep(250);
    assert.equal(await cards.count(), 1);
    await ctx.setOffline(true);
    await capture("Offline memory");
    await page.getByText(/Offline · pending/).waitFor();
    await ctx.setOffline(false);
    await cards.filter({ hasText: "Offline memory" }).waitFor();
    await page.setViewportSize({ width: 320, height: 800 });
    await shot("mobile");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1440, height: 1000 });
    const peer = await ctx.newPage();
    await peer.goto(page.url());
    await peer.locator(".uw-thought-card").first().waitFor();
    await button("Edit", cards.filter({ hasText: "Offline memory" })).click();
    await button("Edit", peer.locator(".uw-thought-card").filter({ hasText: "Offline memory" })).click();
    delay = true;
    await field.fill("My version");
    await page.getByText("Saving…", { exact: true }).waitFor();
    await field.fill("My version after typing more");
    await button("Done").click();
    await cards.filter({ hasText: "typing more" }).waitFor();
    await peer.getByLabel("Thought", { exact: true }).fill("A concurrent version");
    await button("Done", peer).click();
    await peer.getByText(/changed elsewhere/).waitFor();
    await peer.getByText("A concurrent version", { exact: true }).waitFor();
    await shot("resolved-remote");
    peer.once("dialog", (dialog) => dialog.accept());
    await button("Discard local version", peer).click();
    await peer.getByText(/changed elsewhere/).waitFor({ state: "hidden" });
    await peer.close();
    console.log(
      "PASS capture, multiline text, search, links, archive, reload, lost acknowledgement, offline, mobile, in-flight edits and tab conflict",
    );
    await page.goto(origin + "/editor");
    const editor = page.locator(".tiptap[contenteditable=true]").first();
    await editor.waitFor();
    await editor.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" My first words.");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    const read = () =>
      page.evaluate(() => [
        getSelection().toString(),
        document.querySelector(".ProseMirror").innerText,
        document.querySelector('[data-tour="session"] strong').textContent,
        document.querySelector(".uw-editor-paper-scroll").scrollTop,
      ]);
    await sleep(300);
    const before = await read();
    assert.ok(before[0]);
    assert.ok(before[3] > 0, "Verify scroll recovery well below the top of the paper");
    assert.ok(Number(before[2]) > 0);
    await button("Open ideas").click();
    await page.getByRole("dialog", { name: "Idea Studio" }).waitFor();
    await capture("A thought beside the manuscript.");
    await cards.filter({ hasText: "beside the manuscript" }).waitFor();
    await shot("editor");
    await button("Canvas").click();
    await page.locator(".ic-note").first().waitFor();
    await button("Back").click();
    await page.getByLabel("New thought", { exact: true }).waitFor();
    await accessibility(".uw-idea-drawer");
    await page.getByText("Quick capture shortcut").click();
    await page.getByLabel("Capture shortcut").selectOption("KeyI");
    await page.getByLabel("New thought", { exact: true }).fill("Unsubmitted draft");
    await button("Close ideas").click();
    await sleep(250);
    assert.deepEqual(await read(), before);
    await button("Enter focus mode").click();
    await sleep(350);
    await page.keyboard.press("Control+Alt+Shift+i");
    await page.getByLabel("New thought", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("New thought", { exact: true }).inputValue(), "Unsubmitted draft");
    await page.getByLabel("New thought", { exact: true }).fill("");
    await page.keyboard.press("Escape");
    await button("Exit focus mode").waitFor();
    await sleep(100);
    assert.deepEqual((await read()).slice(0, 3), before.slice(0, 3));
    await button("Exit focus mode").click();
    await page.setViewportSize({ width: 320, height: 800 });
    await sleep(400);
    await button("Open ideas").click();
    await page.getByLabel("New thought", { exact: true }).waitFor();
    await shot("phone-drawer");
    assert.ok(await page.locator(".uw-idea-drawer").evaluate((el) => el.scrollWidth <= el.clientWidth));
    await button("Open Idea Studio").click();
    await page.waitForURL(/ideas\?view=studio/);
    await page.getByRole("link", { name: "Freeform Canvas" }).waitFor();
    await page.getByRole("link", { name: "Freeform Canvas" }).click();
    await button("List view").click();
    await cards.filter({ hasText: "beside the manuscript" }).waitFor();
    assert.ok(doc.revision > 1);
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => {
      localStorage.setItem("uno-writing-language", "es");
      localStorage.setItem("uno-writing-theme", "dark");
    });
    await page.reload();
    await page.getByLabel("Nuevo pensamiento", { exact: true }).waitFor();
    await shot("tablet");
    await accessibility(".uw-thoughts");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.evaluate(() => localStorage.setItem("uno-writing-language", "en"));
    user = other;
    await page.reload();
    await page.getByText("Your next thought has a place here.").waitFor();
    assert.equal(await cards.count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS active editor selection, session words, scroll, Focus Mode, shortcut, safe navigation, account switch",
      loads,
      "reads",
    );
  } catch (e) {
    await shot("failure");
    console.error(errors);
    throw e;
  } finally {
    await ctx.close();
    await server.close();
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
