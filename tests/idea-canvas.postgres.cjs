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
  const load = (scope = project, board = project) => rpc("idea_canvas", owner, scope, board);
  const id = uuid(),
    second = uuid(),
    token = uuid(),
    g = { id: uuid(), name: "Place", x: -17, y: 34, w: 340, h: 291 };
  const place = { id, x: 1, y: 83, group_id: g.id, color: "sage", width: 250, expanded: false };
  const save = (revision, changes = [place], mutation = token, board = project) =>
    rpc(
      "save_canvas",
      owner,
      project,
      board,
      revision,
      mutation,
      "Memories",
      JSON.stringify([g]),
      JSON.stringify(changes),
    );
  async function reject(fn, pattern) {
    await db.query("savepoint failure");
    await assert.rejects(fn, pattern);
    await db.query("rollback to failure");
  }
  try {
    await rpc("save_idea", owner, id, 0, uuid(), "Unchanged", false, [project]);
    await rpc("save_idea", owner, second, 0, uuid(), "Inbox", false, []);
    assert.equal((await load()).items.length, 1);
    assert.equal((await save(0)).revision, 1);
    assert.equal((await save(0)).revision, 1);
    assert.deepEqual((await load()).groups, [g]);
    assert.equal((await load()).items[0].place.color, "sage");
    assert.equal((await load(null, owner)).items[0].place, null);
    await reject(() => save(0, [], uuid()), /canvas_revision_conflict/);
    await reject(() => save(1, [{ ...place, id: second }], uuid()), /invalid_resource_selection/);
    await reject(() => load(foreign, foreign), /project_not_found/);
    await reject(() => save(1, [{ ...place, group_id: uuid() }], uuid()), /invalid_resource_selection/);
    const named = uuid();
    await save(0, [{ ...place, x: 111 }], uuid(), named);
    assert.equal((await load(project, named)).items[0].place.x, 111);
    assert.equal((await load()).items[0].place.x, 1);
    await save(1, [{ id, removed: true }], uuid(), named);
    assert.equal((await load(project, named)).items[0].place, null);
    assert.equal((await load()).items[0].body, "Unchanged");
    await db.query("set local test.uid='" + other + "'");
    await reject(() => load(), /account_changed/);
    await reject(() => save(1), /account_changed/);
    for (const table of ["writing_idea_boards", "writing_idea_positions"]) {
      assert.equal((await db.query("select * from " + table)).rowCount, 0);
      await reject(() => db.query("delete from " + table), /permission denied/);
    }
    await db.query(
      "reset role;update ai_effective_entitlements set status='expired';set local role authenticated",
    );
    await reject(() => load(), /writing_workspace_pro_required/);
    await reject(() => save(1), /writing_workspace_pro_required/);
    console.log("PASS canvas scope, named boards, layout persistence, RLS, Pro gate, retry and conflict");
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
