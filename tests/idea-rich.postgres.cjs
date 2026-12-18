const assert = require("node:assert/strict");
const { randomUUID: uuid } = require("node:crypto");
const { fixture, owner, other, project, foreign } = require("./helpers/idea-postgres.cjs");
async function test(db) {
  const rpc = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") v",
        args,
      )
    ).rows[0].v;
  async function reject(fn, pattern) {
    await db.query("savepoint rejected");
    await assert.rejects(fn, pattern);
    await db.query("rollback to rejected");
  }
  const a = uuid(),
    b = uuid(),
    c = uuid(),
    asset = uuid(),
    source = uuid(),
    privateId = uuid(),
    doc = uuid();
  const batch = (cards) => rpc("capture_batch", owner, project, JSON.stringify(cards));
  const list = async (q = "", f = {}) =>
    (await rpc("search_thoughts", owner, q, false, false, project, null, null, f)).items;
  const extras = () => rpc("idea_extras", owner, a);
  const attach = (id, body) => rpc("attach_idea", owner, a, id, body);
  const cards = [
    { id: a, body: "Pier\nTwo" },
    { id: b, body: "Morning" },
  ];
  await reject(() => batch([cards[0], { id: c, body: "  " }]), /invalid_idea/);
  assert.equal((await list()).length, 0);
  await batch(cards);
  await batch(cards);
  assert.equal((await list()).length, 2);
  const data = {
    title: "Voyage",
    category: "Memory",
    tags: "River, family",
    location: "Venice",
    people: "Rosa",
    notes: "a mosaic",
  };
  const mutation = uuid();
  const save = () => rpc("save_idea_details", owner, a, 0, mutation, data);
  await save();
  assert.equal((await save()).revision, 1);
  await reject(() => rpc("save_idea_details", owner, a, 0, uuid(), data), /idea_revision_conflict/);
  await db.query(`reset role;insert into ai_documents values('${source}','${owner}','Travel diary'),('${privateId}','${other}','Secret');
 insert into writing_documents(id,user_id,mutation_id) values ('${doc}','${owner}',gen_random_uuid());set local role authenticated`);
  await reject(() => attach(asset, { kind: "source", ref: privateId }), /resource_not_found/);
  await attach(asset, { kind: "source", ref: source });
  await attach(asset, { kind: "source", ref: source });
  await attach(uuid(), { kind: "document", ref: doc });
  await attach(uuid(), { kind: "image", name: "Family photo", digest: "a".repeat(64) });
  await attach(uuid(), { kind: "link", name: "Maps", url: "https://example.com/river" });
  await reject(
    () => attach(uuid(), { kind: "link", name: "unsafe", url: "javascript:alert(1)" }),
    /check constraint/,
  );
  assert.equal((await extras()).assets.length, 4);
  for (const q of ["mosaic", "rosa", "voyage", "Venice", "Memory", "Travel diary", "Maps", "photo"])
    assert.equal((await list(q))[0].id, a);
  await rpc("mark_idea", owner, a, 0, uuid(), true, [doc]);
  await rpc("save_idea_event", owner, a, 0, uuid(), "2020-11", "2021-02", false, "Home");
  const board = uuid();
  await rpc(
    "save_canvas",
    owner,
    project,
    board,
    0,
    uuid(),
    "Venice",
    "[]",
    JSON.stringify([{ id: a, x: 5, y: 20, width: 252, group_id: null, color: "sage", expanded: false }]),
  );
  assert.equal(
    (
      await list("", {
        board,
        color: "sage",
        kind: "source",
        tag: "Family",
        category: "memory",
        document: doc,
        pinned: true,
        date: "2021-01",
      })
    ).length,
    1,
  );
  assert.equal((await list("", { date: "undated" }))[0].id, b);
  assert.equal((await list("", { date: "2022" })).length, 0);
  await attach(asset, { kind: "visibility", hidden: true });
  assert.equal((await list("diary")).length, 0);
  await attach(asset, { kind: "visibility", hidden: false });
  await db.query(`reset role;delete from ai_documents where id='${source}';set local role authenticated`);
  assert.equal((await extras()).assets.length, 3);
  assert.equal((await list("Voyage"))[0].body, cards[0].body);
  if (process.env.IDEA_SEARCH_TIMINGS) {
    // Measure a worst-case full miss, with a metadata row on every new card.
    let size = 2;
    for (const target of [25, 100, 250, 500]) {
      while (size < target) {
        const more = Array.from({ length: Math.min(50, target - size) }, (_, i) => ({
          id: uuid(),
          body: "Station " + (size + i),
        }));
        await batch(more);
        for (const card of more) await rpc("save_idea_details", owner, card.id, 0, uuid(), data);
        size += more.length;
      }
      const samples = [];
      for (let i = 0; i < 11; i++) {
        const start = performance.now();
        assert.deepEqual(await list("nonexistent keyword"), []);
        if (i > 0) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      console.log(
        target,
        "thoughts, median full search miss (ms)",
        ((samples[4] + samples[5]) / 2).toFixed(2),
      );
    }
  }
  await db.query("set local test.uid='" + other + "'");
  for (const table of ["writing_idea_details", "writing_idea_assets"]) {
    assert.equal((await db.query("select * from " + table)).rowCount, 0);
    await reject(() => db.query("delete from " + table), /permission denied/);
  }
  await reject(extras, /account_changed/);
  await reject(() => rpc("idea_extras", other, a), /resource_not_found/);
  await reject(
    () => rpc("capture_batch", other, project, JSON.stringify(cards)),
    /invalid_resource_selection/,
  );
  await db.query(
    "reset role;update ai_effective_entitlements set status='expired';set local role authenticated",
  );
  await reject(
    () => rpc("capture_batch", other, foreign, JSON.stringify(cards)),
    /writing_workspace_pro_required/,
  );
  console.log(
    "PASS atomic batch, replay, metadata, filters, ownership, RLS, Pro, hidden attachments, reference cleanup and conflicts",
  );
}
(async () => {
  const db = await fixture(true);
  try {
    await test(db);
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
