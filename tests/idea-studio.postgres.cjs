const { fixture, owner, other, project, second, foreign } = require("./helpers/idea-postgres.cjs");
const assert = require("node:assert/strict"),
  { randomUUID: uuid } = require("node:crypto");
(async () => {
  const db = await fixture();
  const id = uuid(),
    mutation = uuid(),
    body = "  A memory\nkept intact.  ";
  const query = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.value;
  const save = (
    revision = 0,
    ids = [project, second],
    token = mutation,
    archived = false,
    text = body,
    key = id,
  ) =>
    query("select workspace_save_idea($1,$2,$3,$4,$5,$6,$7) value", [
      owner,
      key,
      revision,
      token,
      text,
      archived,
      ids,
    ]);
  const list = (archived = false, inbox = false, search = "", key = owner, cursor = null) =>
    query("select workspace_find_ideas($1,$2,$3,$4,null,$5,$6) value", [
      key,
      search,
      archived,
      inbox,
      cursor?.updated_at,
      cursor?.id,
    ]);
  const reject = async (fn, expected) => {
    await db.query("savepoint check_error");
    await assert.rejects(fn, expected);
    await db.query("rollback to check_error");
  };
  try {
    assert.equal((await save()).body, body);
    assert.equal((await save()).revision, 1);
    assert.equal((await list()).items[0].project_ids.length, 2);
    assert.equal((await list(false, false, "memoir")).items.length, 1);
    assert.equal((await list(false, true)).items.length, 0);
    await reject(() => save(1, [foreign], uuid()), /invalid_resource_selection/);
    await reject(() => save(0, [], uuid()), /idea_revision_conflict/);
    await reject(() => save(1, [], uuid(), false, " \n"), /invalid_idea/);
    await reject(() => query("delete from writing_ideas"), /permission denied/);
    await reject(
      () => query("insert into writing_idea_projects values ($1,$2,$3)", [owner, id, foreign]),
      /permission denied/,
    );
    await db.query(`set local test.uid = '${other}'`);
    for (const table of ["writing_ideas", "writing_idea_projects"])
      assert.equal(await query("select count(*)::int value from " + table), 0);
    await reject(() => list(), /account_changed/);
    await reject(() => save(1, [], uuid()), /account_changed/);
    await db.query(`set local test.uid = '${owner}'`);
    assert.equal((await save(1, [], uuid(), true)).revision, 2);
    assert.equal((await list()).items.length, 0);
    assert.equal((await list(true, true)).items[0].body, body);
    await save(2, [], uuid());
    assert.equal((await list(false, true)).items.length, 1);
    for (let i = 0; i < 32; i++) await save(0, [], uuid(), false, "Card " + i, uuid());
    const first = (await list()).items;
    assert.equal(first.length, 31);
    const next = (await list(false, false, "", owner, first[29])).items;
    assert.equal(new Set([...first.slice(0, 30), ...next].map((x) => x.id)).size, 33);
    await db.query(
      "reset role; update ai_effective_entitlements set status='expired'; set local role authenticated",
    );
    assert.equal(await query("select count(*)::int value from writing_ideas"), 0);
    await reject(() => save(3, [], uuid()), /writing_workspace_pro_required/);
    await db.query("reset role; set local role anon");
    await reject(() => list(), /permission denied/);
    console.log(
      "PASS migration, owner RLS, Pro & anonymous gates, atomic links, replay, stale revisions, archive/restore, search and cursor pagination",
    );
  } finally {
    await db.query("rollback");
    await db.end();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
