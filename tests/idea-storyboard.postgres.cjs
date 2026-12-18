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
    const a = uuid(),
      b = uuid(),
      doc = uuid(),
      privateId = uuid();
    const draft = {
      title: "Chapter",
      content: { type: "doc", content: [{ type: "paragraph" }] },
      plain_text: "",
      status: "active",
      favorite: false,
      ai_allowed: false,
    };
    await rpc("save_document", doc, 0, uuid(), draft);
    await db.query("set local test.uid='" + other + "'");
    await rpc("save_document", privateId, 0, uuid(), draft);
    await db.query("set local test.uid='" + owner + "'");
    await rpc("save_idea", owner, a, 0, uuid(), "A", false, [project]);
    await rpc("save_idea", owner, b, 0, uuid(), "B", false, []);
    const col = { id: uuid(), name: "Leaving", collapsed: false, cards: [a], document_id: doc };
    const token = uuid();
    const save = (revision, patch = {}, mutation = uuid(), board = project) =>
      rpc(
        "save_storyboard",
        owner,
        project,
        board,
        revision,
        mutation,
        JSON.stringify([{ ...col, ...patch }]),
      );
    const mark = (docs, rev = 0) => rpc("mark_idea", owner, b, rev, uuid(), true, docs);
    const load = () => rpc("storyboard", owner, project, project);
    const linked = async () => (await rpc("manuscript_ideas", owner, doc)).items;
    assert.equal((await load()).documents.length, 1);
    assert.equal((await save(0, {}, token)).revision, 1);
    assert.equal((await save(0, {}, token)).revision, 1);
    assert.deepEqual((await load()).columns, [col]);
    await reject(() => save(0), /story_revision_conflict/);
    await reject(() => save(1, { cards: [a, a] }), /invalid_resource_selection/);
    await reject(() => save(1, { cards: [b] }), /invalid_resource_selection/);
    await reject(() => save(1, { document_id: privateId }), /invalid_resource_selection/);
    await reject(() => save(1, {}, uuid(), foreign), /resource_not_found/);
    await reject(() => mark([privateId]), /invalid_resource_selection/);
    await reject(() => rpc("manuscript_ideas", owner, privateId), /document_not_found/);
    await mark([doc]);
    await reject(() => mark([]), /story_revision_conflict/);
    assert.equal((await linked()).filter((i) => i.linked).length, 2);
    await save(1, { cards: [] });
    assert.deepEqual(
      (await linked()).map((i) => i.body),
      ["B"],
    );
    await mark([], 1);
    assert.equal((await linked())[0].linked, false);
    await rpc("save_idea", owner, b, 1, uuid(), "B", true, []);
    assert.deepEqual(await linked(), []);
    await db.query("set local test.uid='" + other + "'");
    await reject(() => load(), /account_changed/);
    await reject(() => mark([]), /account_changed/);
    await reject(() => save(2), /account_changed/);
    for (const table of [
      "writing_storyboards",
      "writing_story_columns",
      "writing_idea_marks",
      "writing_idea_documents",
    ]) {
      assert.equal((await db.query("select * from " + table)).rowCount, 0);
      await reject(() => db.query("delete from " + table), /permission denied/);
    }
    await db.query(
      "reset role; update ai_effective_entitlements set status='expired';set local role authenticated",
    );
    await reject(() => load(), /writing_workspace_pro_required/);
    await reject(() => save(2), /writing_workspace_pro_required/);
    console.log(
      "PASS storyboard layout replay, CAS, pins, document and chapter links, archive, ownership, RLS and Pro gate",
    );
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
