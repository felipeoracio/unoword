const assert = require("node:assert/strict");
const { randomUUID: uuid } = require("node:crypto");
const { fixture, owner, other, project, second, foreign } = require("./helpers/idea-postgres.cjs");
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
    const a = uuid(),
      b = uuid(),
      c = uuid(),
      d = uuid(),
      board = uuid();
    const read = (scope = project, key = project) => rpc("idea_map", owner, scope, key);
    const node = { id: a, x: 42, y: 87, width: 241, expanded: false, central: true };
    const link = { source: a, target: b, label: "Inspired by" };
    const save = (rev, nodes = [], links = [], token = uuid(), key = project) =>
      rpc("save_idea_map", owner, project, key, rev, token, JSON.stringify(nodes), JSON.stringify(links));
    await rpc("save_idea", owner, a, 0, uuid(), "Theme", false, [project, second]);
    await rpc("save_idea", owner, b, 0, uuid(), "Another", false, [project, second]);
    await rpc("save_idea", owner, c, 0, uuid(), "Elsewhere", false, [second]);
    await db.query("set local test.uid='" + other + "'");
    await rpc("save_idea", other, d, 0, uuid(), "Not yours", false, [foreign]);
    await db.query("set local test.uid='" + owner + "'");
    const before = await rpc("idea_canvas", owner, project, project);
    assert.equal((await read()).items.length, 2);
    const token = uuid();
    assert.equal((await save(0, [node], [link], token)).revision, 1);
    assert.equal((await save(0, [node], [link], token)).revision, 1);
    assert.deepEqual((await read()).links, [link]);
    assert.equal((await read()).items.find((i) => i.id === a).place.central, true);
    assert.deepEqual((await read(second, second)).links, []);
    assert.equal((await read(null, owner)).items.find((i) => i.id === a).place, null);
    await reject(() => save(0), /map_revision_conflict/);
    for (const target of [a, c, d])
      await reject(() => save(1, [{ ...node, x: 89 }], [{ ...link, target }]), /invalid_resource_selection/);
    await reject(() => save(1, [{ ...node, id: d }]), /invalid_resource_selection/);
    await reject(() => save(1, [], [], uuid(), board), /resource_not_found/);
    await reject(() => read(foreign, foreign), /project_not_found/);
    assert.equal((await read()).items.find((i) => i.id === a).place.x, 42);
    await save(1, [], [{ ...link, label: "New" }]);
    assert.equal((await read()).links[0].label, "New");
    await rpc("save_idea", owner, b, 1, uuid(), "Another", true, [project, second]);
    assert.deepEqual((await read()).links, []);
    await rpc("save_idea", owner, b, 2, uuid(), "Another", false, [project, second]);
    assert.equal((await read()).links[0].label, "New");
    await save(2, [], [{ ...link, removed: true }]);
    assert.deepEqual((await read()).links, []);
    await rpc(
      "save_canvas",
      owner,
      project,
      board,
      0,
      uuid(),
      "Chapters",
      "[]",
      JSON.stringify([{ ...node, color: "blue", group_id: null }]),
    );
    assert.equal((await read(project, board)).items.length, 1);
    await reject(() => save(0, [], [link], uuid(), board), /invalid_resource_selection/);
    await save(0, [{ ...node, x: -134 }], [], uuid(), board);
    assert.equal((await read(project, board)).items[0].place.x, -134);
    assert.equal((await read()).items.find((i) => i.id === a).place.x, 42);
    assert.deepEqual(
      (await rpc("idea_canvas", owner, project, project)).items,
      before.items.map((i) => (i.id === b ? { ...i, revision: 3 } : i)),
    );
    await save(3, [], [link]);
    await db.query("set local test.uid='" + other + "'");
    await reject(() => read(), /account_changed/);
    await reject(() => save(4), /account_changed/);
    await reject(
      () => rpc("save_idea_map", other, null, other, 0, uuid(), "[]", JSON.stringify([link])),
      /invalid_resource_selection/,
    );
    for (const table of ["writing_idea_maps", "writing_idea_map_nodes", "writing_idea_connections"]) {
      assert.equal((await db.query("select * from " + table)).rowCount, 0);
      await reject(() => db.query("delete from " + table), /permission denied/);
    }
    await db.query(
      "reset role; update ai_effective_entitlements set status='expired';set local role authenticated",
    );
    await reject(() => read(), /writing_workspace_pro_required/);
    await reject(() => save(4), /writing_workspace_pro_required/);
    console.log(
      "PASS map position and link independence, scoped membership, archive/restore, labels, delete, replay, stale/atomic saves, RLS and Pro",
    );
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
