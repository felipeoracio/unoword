-- Personal thoughts are independent of manuscripts, AI resources and activity.
begin;
create table public.writing_ideas (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  body text not null check (length(body) between 1 and 20000 and body ~ '[^[:space:]]'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision bigint not null default 1 check (revision > 0),
  mutation_id uuid not null,
  primary key(user_id,id)
);
create index writing_ideas_recent on public.writing_ideas(user_id, (archived_at is not null), updated_at desc, id desc);
create table public.writing_idea_projects (
  user_id uuid not null,
  idea_id uuid not null,
  project_id uuid not null,
  primary key(user_id,idea_id,project_id),
  foreign key(user_id,idea_id) references public.writing_ideas(user_id,id) on delete cascade,
  foreign key(user_id,project_id) references public.writing_projects(user_id,id) on delete cascade
);
create index writing_idea_project_lookup on public.writing_idea_projects(user_id,project_id,idea_id);
alter table public.writing_ideas enable row level security;
alter table public.writing_idea_projects enable row level security;
revoke all on public.writing_ideas, public.writing_idea_projects from public, anon, authenticated;
grant select on public.writing_ideas, public.writing_idea_projects to authenticated;
create policy read_own_ideas on public.writing_ideas for select to authenticated
  using (user_id = (select auth.uid()) and (select public.workspace_has_pro_access()));
create policy read_own_links on public.writing_idea_projects for select to authenticated
  using (user_id = (select auth.uid()) and (select public.workspace_has_pro_access()));

-- No direct DML grants. Lock a single owner's card, including simultaneous creates.
create function public.workspace_save_idea(p_owner uuid, p_id uuid, p_revision bigint, p_mutation uuid,
  p_body text, p_archived boolean, p_projects uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := public.workspace_project_owner();
  previous public.writing_ideas;
  result public.writing_ideas;
begin
  if uid is null or uid is distinct from p_owner then raise exception 'account_changed'; end if;
  if p_id is null or p_mutation is null or p_archived is null or p_projects is null
     or cardinality(p_projects) > 100 or p_revision is null or p_revision < 0
     or p_body is null or length(p_body)>20000 or p_body !~ '[^[:space:]]'
  then raise exception 'invalid_idea'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || p_id::text, 0));
  select * into previous from public.writing_ideas where user_id=uid and id=p_id for update;
  if previous.mutation_id = p_mutation then
    return to_jsonb(previous);
  end if;
  if coalesce(previous.revision,0) <> p_revision then raise exception 'idea_revision_conflict'; end if;
  -- Archived projects may retain old links but cannot receive new ones.
  if cardinality(p_projects) <> (
    select count(*) from public.writing_projects p where p.user_id=uid and p.id=any(p_projects)
      and (p.status <> 'archived' or exists (
        select 1 from public.writing_idea_projects l where l.user_id=uid and l.idea_id=p_id and l.project_id=p.id
      ))
  ) then raise exception 'invalid_resource_selection'; end if;
  if previous.id is null then
    insert into public.writing_ideas(user_id,id,body,mutation_id,archived_at)
    values (uid,p_id,p_body,p_mutation,case when p_archived then now() end) returning * into result;
  else
    update public.writing_ideas set body=p_body, mutation_id=p_mutation, revision=revision+1,
      archived_at=case when p_archived then coalesce(archived_at,now()) end, updated_at=clock_timestamp()
    where user_id=uid and id=p_id returning * into result;
  end if;
  delete from public.writing_idea_projects where user_id=uid and idea_id=p_id and not (project_id=any(p_projects));
  insert into public.writing_idea_projects(user_id,idea_id,project_id)
    select uid,p_id,unnest(p_projects) on conflict do nothing;
  return to_jsonb(result);
end $$;

-- Literal substring search. Cursor includes a UUID tie-breaker.
create function public.workspace_find_ideas(p_owner uuid, p_search text, p_archived boolean, p_inbox boolean,
  p_project uuid, p_before timestamptz, p_before_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare uid uuid := public.workspace_project_owner();
begin
  if uid is null or uid is distinct from p_owner then raise exception 'account_changed'; end if;
  return jsonb_build_object('user_id',uid,
    'projects',case when p_before is null then coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',status) order by name,id)
      from public.writing_projects where user_id=uid
    ),'[]'::jsonb) end,
    'items',coalesce((select jsonb_agg(to_jsonb(row_data) order by updated_at desc,id desc) from (
      select i.*,array(select project_id from public.writing_idea_projects
        where user_id=uid and idea_id=i.id order by project_id) project_ids
      from public.writing_ideas i
      where i.user_id=uid and (i.archived_at is not null)=p_archived
        and (p_before is null or (i.updated_at,i.id)<(p_before,p_before_id))
        and (not p_inbox or not exists(select 1 from public.writing_idea_projects where user_id=uid and idea_id=i.id))
        and (p_project is null or exists(select 1 from public.writing_idea_projects
          where user_id=uid and idea_id=i.id and project_id=p_project))
        and (p_search='' or strpos(lower(i.body),lower(p_search))>0 or exists (
          select 1 from public.writing_idea_projects l join public.writing_projects p
          on p.user_id=l.user_id and p.id=l.project_id
          where l.user_id=uid and l.idea_id=i.id and strpos(lower(p.name),lower(p_search))>0
        ))
      order by i.updated_at desc,i.id desc limit 31
    ) row_data),'[]'::jsonb));
end $$;
revoke all on function public.workspace_save_idea(uuid,uuid,bigint,uuid,text,boolean,uuid[]),
  public.workspace_find_ideas(uuid,text,boolean,boolean,uuid,timestamptz,uuid) from public,anon;
grant execute on function public.workspace_save_idea(uuid,uuid,bigint,uuid,text,boolean,uuid[]),
  public.workspace_find_ideas(uuid,text,boolean,boolean,uuid,timestamptz,uuid) to authenticated;
commit;
