const { fixture, owner, other, project, foreign } = require("./helpers/idea-postgres.cjs");
const { randomUUID: uuid } = require("node:crypto"),
  assert = require("node:assert/strict");
(async () => {
  const db = await fixture();
  const rpc = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") value",
        args,
      )
    ).rows[0].value;
  async function reject(fn, re) {
    await db.query("savepoint rejected");
    await assert.rejects(fn, re);
    await db.query("rollback to rejected");
  }
  try {
    const [a, b, c, d, e] = Array.from({ length: 5 }, () => uuid());
    for (const [i, id] of [a, b, c, d, e].entries())
      await rpc("save_idea", owner, id, 0, uuid(), "Memory " + i, false, i === 4 ? [] : [project]);
    const load = (scope = project, board = project) => rpc("idea_timeline", owner, scope, board);
    const save = (id, start, end = null, approx = false, rev = 0, token = uuid()) =>
      rpc("save_idea_event", owner, id, rev, token, start, end, approx, "Travel");
    const initial = await load();
    assert.equal(initial.items.length, 4);
    assert(initial.items.every((i) => i.starts_on === null && i.ends_on === null && !i.approximate));
    const before = await rpc("storyboard", owner, project, project);
    const m = uuid();
    assert.equal((await save(a, "2016-02-29", null, false, 0, m)).revision, 1);
    assert.equal((await save(a, "2016-02-29", null, false, 0, m)).revision, 1);
    await reject(() => save(a, "2014"), /event_revision_conflict/);
    for (const pair of [
      [null, "2015"],
      ["2019-02-29"],
      ["0000"],
      ["2012-00"],
      ["2016-10-31", "2016-09"],
      ["2016-03-00"],
      ["19"],
      ["2022-2"],
      ["2016-01-01T10:00"],
    ]) {
      await reject(() => save(b, ...pair), /invalid_idea_event/);
    }
    await reject(() => save(b, null, null, true), /invalid_idea_event/);
    await save(b, "1999", "2002-02", true);
    await save(c, "2016-02");
    let { items } = await load();
    assert.deepEqual(
      items.map((i) => i.id),
      [b, c, a, d],
    );
    assert.deepEqual(
      items.map((i) => i.starts_on),
      ["1999", "2016-02", "2016-02-29", null],
    );
    assert.equal(items[0].ends_on, "2002-02");
    assert(items[0].approximate);
    assert.deepEqual(await rpc("storyboard", owner, project, project), before);
    assert.equal((await load(null, owner)).items.length, 5);
    const named = uuid();
    await rpc(
      "save_canvas",
      owner,
      project,
      named,
      0,
      uuid(),
      "Moments",
      "[]",
      JSON.stringify([{ id: b, x: 30, y: 120, width: 256, expanded: false, color: "sage", group_id: null }]),
    );
    assert.deepEqual(
      (await load(project, named)).items.map((i) => i.id),
      [b],
    );
    await save(b, null, null, false, 1);
    assert.equal((await load(project, named)).items[0].starts_on, null);
    await reject(() => load(foreign, foreign), /project_not_found/);
    await rpc("save_idea", owner, b, 1, uuid(), "Memory 1", true, [project]);
    assert.equal((await load()).items.length, 3);
    await reject(() => save(b, "2011", null, false, 2), /resource_not_found/);
    await db.query("set local test.uid='" + other + "'");
    await reject(() => load(), /account_changed/);
    await reject(() => save(c, "2021"), /account_changed/);
    await reject(
      () => rpc("save_idea_event", other, c, 0, uuid(), "2001", null, false, ""),
      /resource_not_found/,
    );
    assert.equal((await db.query("select * from writing_idea_events")).rowCount, 0);
    await reject(() => db.query("delete from writing_idea_events"), /permission denied/);
    await db.query(
      "reset role; update ai_effective_entitlements set status='expired';set local role authenticated",
    );
    await reject(() => load(), /writing_workspace_pro_required/);
    await reject(() => save(a, "2017"), /writing_workspace_pro_required/);
    console.log(
      "PASS Timeline calendar validation, ordering, precision, undated, range, scope, independence, revisions, archive, RLS and Pro",
    );
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
