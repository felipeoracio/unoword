// Exercise the real scope and board RPCs with a disposable subset of the Library schema.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { fixture, owner, project, second, other } = require("./helpers/idea-postgres.cjs");
const uuid = require("node:crypto").randomUUID;
async function test(db) {
  const migration = (name) =>
    fs.readFileSync(path.resolve(__dirname, "../supabase/migrations/" + name + ".sql"), "utf8");
  const projects = migration("20261109010000_multi_project_workspace");
  const sharing = migration("20261123224404_document_ai_context_sharing");
  const fn = (src, name) =>
    src.match(new RegExp("create or replace function public.workspace_" + name + "\\([\\s\\S]*?\\$\\$;"))[0];
  const [a, b, privateSource, off, doc, otherDoc, board, one, two] = Array.from({ length: 9 }, () => uuid());
  await db.query(`reset role;
 create table ai_documents(id uuid,user_id uuid,enabled boolean,processing_status text,document_title text,source_kind text,summary text,description text,source_url text,updated_at timestamptz);
 create table ai_memories(id uuid,user_id uuid,source_id uuid);
 create table ai_writing_sessions(id uuid,user_id uuid,save_to_memory boolean);
 create table ai_suggestions(id uuid,user_id uuid,source_ids uuid[],context_summary text,project_id uuid);
 create table ai_feedback(id uuid,user_id uuid,suggestion_id uuid);
 create table ai_profiles(id uuid,user_id uuid);
 create table ai_document_chunks(id uuid,user_id uuid,document_id uuid);
 create table ai_writing_chunks(id uuid,user_id uuid,writing_session_id uuid);
 ${projects.match(/create table if not exists public.writing_project_resources [\s\S]*?\n\);/)[0]}
 ${["suggestion_project", "resource_owned", "resource_in_scope", "context_rows", "document_passages"].map((name) => fn(projects, name)).join("\n")}
 ${fn(sharing, "document_context_target")}
 ${fn(sharing, "ai_scope")}
 insert into ai_documents(id,user_id,enabled,processing_status,summary) values
 ('${a}','${owner}',true,'ready','Memoir only'),('${b}','${owner}',true,'ready','Essays only'),
 ('${privateSource}','${other}',true,'ready','Another account'),('${off}','${owner}',false,'ready','Disabled');
 insert into writing_project_resources(user_id,project_id,resource_kind,resource_id) values
 ('${owner}','${project}','source','${a}'),('${owner}','${second}','source','${b}'),('${owner}','${project}','source','${off}');
 insert into writing_documents(id,user_id,ai_allowed,plain_text,ai_context_project_ids,mutation_id) values
 ('${doc}','${owner}',true,'Memoir passage',array['${project}'::uuid],gen_random_uuid()),
 ('${otherDoc}','${owner}',true,'Essays passage',array['${second}'::uuid],gen_random_uuid());
 set local role authenticated`);
  const call = async (name, ...args) =>
    (
      await db.query(
        "select workspace_" + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") v",
        args,
      )
    ).rows[0].v;
  const scope = (mode, ids = []) => call("ai_scope", mode, project, false, JSON.stringify(ids));
  const current = await scope("current_project");
  assert.deepEqual(current.source_ids, [a]);
  assert.deepEqual(current.document_ids, [doc]);
  assert.deepEqual(
    (await call("context_rows", "source", current.source_ids)).map((x) => x.summary),
    ["Memoir only"],
  );
  assert.deepEqual(
    (await call("document_passages", current.document_ids, "")).map((x) => x.plain_text),
    ["Memoir passage"],
  );
  for (const mode of ["none", "profile_only"]) {
    const s = await scope(mode);
    assert.deepEqual(s.source_ids, []);
    assert.deepEqual(s.document_ids, []);
  }
  const selected = await scope("selected_resources", [
    { kind: "source", id: b },
    { kind: "source", id: off },
    { kind: "document", id: otherDoc },
  ]);
  assert.deepEqual(selected.source_ids, [b]);
  assert.deepEqual(selected.document_ids, []);
  const all = await scope("all_projects");
  assert.deepEqual(all.source_ids.sort(), [a, b].sort());
  assert.deepEqual(all.document_ids, [doc]);
  await db.query("savepoint denied");
  await assert.rejects(
    () => scope("selected_resources", [{ kind: "source", id: privateSource }]),
    /resource_not_found/,
  );
  await db.query("rollback to denied");
  for (const id of [one, two])
    await call("save_idea", owner, id, 0, uuid(), "Secret " + id, false, [project]);
  await call(
    "save_canvas",
    owner,
    project,
    board,
    0,
    uuid(),
    "Memoir",
    "[]",
    JSON.stringify([{ id: one, x: 0, y: 0, width: 252, expanded: false, group_id: null, color: "cream" }]),
  );
  assert.deepEqual(
    (await call("idea_map", owner, project, board)).items.map((i) => i.id),
    [one],
  );
  await db.query(
    `reset role;update ai_documents set enabled=false where id='${a}';set local role authenticated`,
  );
  assert.deepEqual((await scope("current_project")).source_ids, []);
  assert.deepEqual(await call("context_rows", "source", current.source_ids), []);
  console.log(
    "PASS real AI scope RPCs, source revocation, cross-account, project/document targeting, named board and selected resources",
  );
}
(async () => {
  const db = await fixture();
  try {
    await test(db);
  } finally {
    await db.end();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
