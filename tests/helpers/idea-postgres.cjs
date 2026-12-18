// Disposable local database ONLY. No remote connection or production credentials.
const fs = require("node:fs"),
  path = require("node:path");
const { Client } = require(process.env.IDEA_TEST_PG_MODULE || "pg");
const owner = "00000000-0000-4000-8000-000000000001",
  other = owner.slice(0, -1) + "2";
const project = owner.slice(0, -2) + "11",
  second = owner.slice(0, -2) + "12",
  foreign = owner.slice(0, -2) + "13";
const migration = (name) =>
  fs.readFileSync(path.resolve(__dirname, "../../supabase/migrations", name + ".sql"), "utf8");
async function fixture(rich = false) {
  const host = process.env.IDEA_TEST_SOCKET;
  if (!host?.startsWith("/"))
    throw Error("Set IDEA_TEST_SOCKET to an empty disposable PostgreSQL cluster's local socket directory.");
  const db = new Client({ host, database: "postgres", user: "postgres", password: "" });
  await db.connect();
  const projects = migration("20261109010000_multi_project_workspace");
  const entitlement = migration("20261104020000_substack_pro_integration");
  const sql = [
    "20261217010000_idea_studio",
    "20261218010000_idea_canvas",
    "20261219010000_idea_storyboard",
    "20261220010000_idea_timeline",
    "20261221010000_idea_mind_map",
    ...(rich ? ["20261222010000_idea_rich_capture"] : []),
  ]
    .map((name) =>
      migration(name)
        .replace(/^begin;$/m, "")
        .replace(/^commit;$/m, ""),
    )
    .join("\n");
  try {
    await db.query(`begin;
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${owner}'), ('${other}');
      create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid')::uuid $$;
      grant usage on schema auth to authenticated;
      create table public.ai_effective_entitlements(user_id uuid,plan text,status text,valid_until timestamptz);
      insert into public.ai_effective_entitlements values ('${owner}','pro','active',null),('${other}','pro','active',null);
      ${entitlement.match(/create or replace function public.workspace_has_pro_access\(\)[\s\S]*?\$\$;/)[0]}
      ${projects.match(/create or replace function public.workspace_project_owner\(\)[\s\S]*?\$\$;/)[0]}
      ${projects.match(/create table if not exists public.writing_projects [\s\S]*?\n\);/)[0]}
      insert into writing_projects(id,user_id,name,mutation_id) values
      ('${project}','${owner}','Memoir',gen_random_uuid()), ('${second}','${owner}','Essays',gen_random_uuid()),
      ('${foreign}','${other}','Private',gen_random_uuid());
      grant select on writing_projects to authenticated;
      ${migration("20261023010000_writing_workspace").match(/create table if not exists public.writing_folders [\s\S]*?create index if not exists writing_documents_owner_updated[^;]+;/)[0]}
      alter table writing_documents add column completion_status text default 'draft',
       add column ai_context_all_projects boolean default false, add column ai_context_project_ids uuid[];
      ${migration("20261125194447_nonretryable_workspace_conflicts").match(/CREATE OR REPLACE FUNCTION public.workspace_save_document[\s\S]*?\$function\$;/)[0]}
      alter table writing_documents enable row level security;
      create policy own_documents on writing_documents using(user_id=auth.uid());
      grant select,insert,update on writing_documents to authenticated;
      ${
        rich
          ? `create table public.ai_documents(id uuid primary key,user_id uuid,document_title text);
      alter table ai_documents enable row level security;
      create policy own_sources on ai_documents using(user_id=auth.uid());
      grant select on ai_documents to authenticated;`
          : ""
      }
      ${sql}
      set local role authenticated;
      set local test.uid = '${owner}';`);
    return db;
  } catch (e) {
    await db.end();
    throw e;
  }
}
module.exports = { fixture, owner, other, project, second, foreign };
