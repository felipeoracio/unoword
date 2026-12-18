-- Only metadata and references live here. Private files stay in Storage.
begin;
create table public.writing_idea_details (
 user_id uuid not null, idea_id uuid not null,
 title text not null check(length(title)<=150),
 notes text not null check(length(notes)<=5000),
 category text not null check(length(category)<=80),
 tags text not null check(length(tags)<=500),
 people text not null check(length(people)<=300),
 location text not null check(length(location)<=200),
 revision bigint not null, mutation_id uuid not null,
 primary key(user_id,idea_id),
 foreign key(user_id,idea_id) references public.writing_ideas on delete cascade
);
create table public.writing_idea_assets (
 user_id uuid not null, idea_id uuid not null, id uuid not null,
 kind text not null check(kind in ('source','document','link','image','audio','pdf')),
 name text not null check(length(name) between 1 and 200),
 url text check(length(url)<=2048 and url ~ '^https?://[^[:space:]]+$'),
 document_id uuid references public.writing_documents(id) on delete cascade,
 source_id uuid references public.ai_documents(id) on delete cascade,
 digest text check(digest ~ '^[a-f0-9]{64}$'),
 hidden boolean not null default false,
 created_at timestamptz not null default now(),
 primary key(user_id,idea_id,id),
 foreign key(user_id,idea_id) references public.writing_ideas on delete cascade,
 check((kind='source')=(source_id is not null) and (kind='document')=(document_id is not null)
   and (kind='link')=(url is not null) and (kind in ('image','audio','pdf'))=(digest is not null))
);
create unique index idea_asset_source on public.writing_idea_assets(source_id,user_id,idea_id) where source_id is not null;
create unique index idea_asset_document on public.writing_idea_assets(document_id,user_id,idea_id) where document_id is not null;
do $$
declare t text;
begin
 foreach t in array array['writing_idea_details','writing_idea_assets'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy own_rows on public.%I for select to authenticated using
    (user_id=(select auth.uid()) and (select public.workspace_has_pro_access()))',t);
 end loop;
end $$;

-- One transaction for a reviewed batch. A lost acknowledgement reuses the
-- original IDs. Replay never replaces a previously captured or edited card.
create function public.workspace_capture_batch(p_owner uuid,p_project uuid,p_cards jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); c record;
begin
 if u is distinct from p_owner then raise exception 'account_changed'; end if;
 if jsonb_typeof(p_cards) is distinct from 'array' or jsonb_array_length(p_cards) not between 1 and 50
   or (select count(distinct value->>'id') from jsonb_array_elements(p_cards))<>jsonb_array_length(p_cards)
   or (select sum(length(value->>'body')) from jsonb_array_elements(p_cards))>20000
 then raise exception 'invalid_idea'; end if;
 for c in select * from jsonb_to_recordset(p_cards) r(id uuid,body text) loop
  perform public.workspace_save_idea(u,c.id,0,c.id,c.body,false,
    case when p_project is null then '{}'::uuid[] else array[p_project] end);
 end loop;
 return jsonb_build_object('user_id',u,'count',jsonb_array_length(p_cards));
end $$;

create function public.workspace_idea_extras(p_owner uuid,p_idea uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=public.workspace_project_owner();
begin
 if u is distinct from p_owner then raise exception 'account_changed'; end if;
 if not exists(select from public.writing_ideas where user_id=u and id=p_idea and archived_at is null)
 then raise exception 'resource_not_found'; end if;
 return jsonb_build_object('user_id',u,'id',p_idea,
  'details',(select to_jsonb(d) from public.writing_idea_details d where user_id=u and idea_id=p_idea),
  'assets',coalesce((select jsonb_agg((to_jsonb(a)-'digest')||jsonb_build_object('name',
   coalesce(s.document_title,d.title,a.name)) order by a.created_at,a.id)
   from public.writing_idea_assets a
   left join public.ai_documents s on s.id=a.source_id and s.user_id=u
   left join public.writing_documents d on d.id=a.document_id and d.user_id=u and d.status<>'trashed'
   where a.user_id=u and a.idea_id=p_idea and (a.document_id is null or d.id is not null)
   and (a.source_id is null or s.id is not null)),'[]'));
end $$;

create function public.workspace_save_idea_details(p_owner uuid,p_idea uuid,p_revision bigint,p_mutation uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); old public.writing_idea_details;
begin
 if u is distinct from p_owner then raise exception 'account_changed'; end if;
 perform from public.writing_ideas where user_id=u and id=p_idea and archived_at is null for update;
 if not found then raise exception 'resource_not_found'; end if;
 select * into old from public.writing_idea_details where user_id=u and idea_id=p_idea;
 if old.mutation_id=p_mutation then return to_jsonb(old); end if;
 if coalesce(old.revision,0) is distinct from p_revision then raise exception 'idea_revision_conflict'; end if;
 insert into public.writing_idea_details values(u,p_idea,p_data->>'title',p_data->>'notes',p_data->>'category',
 p_data->>'tags',p_data->>'people',p_data->>'location',p_revision+1,p_mutation)
 on conflict(user_id,idea_id) do update set title=excluded.title,notes=excluded.notes,category=excluded.category,
 tags=excluded.tags,people=excluded.people,location=excluded.location,revision=excluded.revision,
 mutation_id=excluded.mutation_id returning * into old;
 return to_jsonb(old);
end $$;

create function public.workspace_attach_idea(p_owner uuid,p_idea uuid,p_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); k text:=p_data->>'kind'; ref uuid:=(p_data->>'ref')::uuid;
begin
 if u is distinct from p_owner then raise exception 'account_changed'; end if;
 perform from public.writing_ideas where user_id=u and id=p_idea and archived_at is null for update;
 if not found then raise exception 'resource_not_found'; end if;
 if k='visibility' then
  update public.writing_idea_assets set hidden=(p_data->>'hidden')::boolean where user_id=u and idea_id=p_idea and id=p_id;
  if not found then raise exception 'resource_not_found'; end if;
 else
  if (k='source' and not exists(select from public.ai_documents where user_id=u and id=ref))
    or (k='document' and not exists(select from public.writing_documents where user_id=u and id=ref and status<>'trashed'))
  then raise exception 'resource_not_found'; end if;
  if not exists(select from public.writing_idea_assets where user_id=u and idea_id=p_idea and id=p_id)
    and (select count(*) from public.writing_idea_assets where user_id=u and idea_id=p_idea)>=50
  then raise exception 'invalid_resource_selection'; end if;
  insert into public.writing_idea_assets(user_id,idea_id,id,kind,name,url,source_id,document_id,digest)
  values(u,p_idea,p_id,k,coalesce(p_data->>'name',k),p_data->>'url',case when k='source' then ref end,
    case when k='document' then ref end,p_data->>'digest')
  on conflict(user_id,idea_id,id) do nothing;
  if not exists(select from public.writing_idea_assets a where a.user_id=u and a.idea_id=p_idea and a.id=p_id
    and a.kind=k and a.digest is not distinct from (p_data->>'digest') and a.url is not distinct from (p_data->>'url')
    and coalesce(source_id,document_id) is not distinct from ref)
  then raise exception 'idea_revision_conflict'; end if;
 end if;
 return jsonb_build_object('user_id',u,'id',p_id);
exception when unique_violation then raise exception 'invalid_resource_selection';
end $$;

-- Preserve the original date/UUID cursor. Files are never fetched for a search.
create function public.workspace_search_thoughts(p_owner uuid,p_search text,p_archived boolean,p_inbox boolean,
 p_project uuid,p_before timestamptz,p_before_id uuid,p_filters jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); q text:=lower(p_search); f jsonb:=p_filters;
begin
 if u is distinct from p_owner then raise exception 'account_changed'; end if;
 return jsonb_build_object('user_id',u,
 'projects',case when p_before is null then coalesce((select jsonb_agg(jsonb_build_object(
  'id',id,'name',name,'status',status) order by name,id) from public.writing_projects where user_id=u),'[]') end,
 'boards',case when p_before is null then coalesce((select jsonb_agg(jsonb_build_object(
  'id',id,'name',name) order by name,id) from public.writing_idea_boards where user_id=u
  and id<>coalesce(project_id,u) and (p_project is null or project_id=p_project)),'[]') end,
 'items',coalesce((select jsonb_agg(to_jsonb(r) order by updated_at desc,id desc) from (
  select i.*,d.title,d.category,d.tags,
   array(select l.project_id from public.writing_idea_projects l where l.user_id=u and l.idea_id=i.id order by project_id) project_ids,
   (select count(*) from public.writing_idea_assets a where a.user_id=u and a.idea_id=i.id and not a.hidden) attachments
  from public.writing_ideas i
  left join public.writing_idea_details d on d.user_id=u and d.idea_id=i.id
  left join public.writing_idea_events e on e.user_id=u and e.idea_id=i.id
  where i.user_id=u and (i.archived_at is not null)=p_archived
  and (p_before is null or (i.updated_at,i.id)<(p_before,p_before_id))
  and (not p_inbox or not exists(select from public.writing_idea_projects l where l.user_id=u and l.idea_id=i.id))
  and (p_project is null or exists(select from public.writing_idea_projects l where l.user_id=u and l.idea_id=i.id and l.project_id=p_project))
  and (f->>'category' is null or lower(d.category)=lower(f->>'category'))
  and (f->>'tag' is null or lower(f->>'tag')=any(regexp_split_to_array(lower(d.tags),'\s*,\s*')))
  and (f->>'date' is null or (f->>'date'='undated' and e.starts_on is null)
     or (left(e.starts_on,length(f->>'date'))<=f->>'date' and left(coalesce(e.ends_on,e.starts_on),length(f->>'date'))>=f->>'date'))
  and (not coalesce((f->>'pinned')::boolean,false) or exists(select from public.writing_idea_marks m where m.user_id=u and m.idea_id=i.id and m.pinned))
  and (f->>'document' is null or exists(select from public.writing_idea_documents m
    where m.user_id=u and m.idea_id=i.id and m.document_id=(f->>'document')::uuid))
  and (f->>'board' is null and f->>'color' is null or exists(select from public.writing_idea_positions pos
    join public.writing_idea_boards b on b.user_id=pos.user_id and b.id=pos.board_id
    where pos.user_id=u and pos.idea_id=i.id and (p_project is null or b.project_id=p_project)
    and (f->>'board' is null or pos.board_id=(f->>'board')::uuid) and (f->>'color' is null or pos.color=f->>'color')))
  and (f->>'kind' is null or exists(select from public.writing_idea_assets a where a.user_id=u and a.idea_id=i.id
   and not a.hidden and a.kind=f->>'kind'))
  and (q='' or strpos(lower(concat_ws(' ',i.body,d.title,d.notes,d.category,d.tags,d.people,d.location,e.theme)),q)>0
   or exists(select from public.writing_idea_projects l join public.writing_projects p on p.user_id=u and p.id=l.project_id
       where l.user_id=u and l.idea_id=i.id and strpos(lower(p.name),q)>0)
   or exists(select from public.writing_idea_assets a
     left join public.ai_documents s on s.user_id=u and s.id=a.source_id
     left join public.writing_documents w on w.user_id=u and w.id=a.document_id and w.status<>'trashed'
     where a.user_id=u and a.idea_id=i.id and not a.hidden
       and strpos(lower(concat_ws(' ',a.name,a.url,s.document_title,w.title)),q)>0))
  order by i.updated_at desc,i.id desc limit 31) r),'[]'));
end $$;
do $$
declare fn regprocedure;
begin
 foreach fn in array array[
  'public.workspace_capture_batch(uuid,uuid,jsonb)'::regprocedure,
  'public.workspace_idea_extras(uuid,uuid)'::regprocedure,
  'public.workspace_save_idea_details(uuid,uuid,bigint,uuid,jsonb)'::regprocedure,
  'public.workspace_attach_idea(uuid,uuid,uuid,jsonb)'::regprocedure,
  'public.workspace_search_thoughts(uuid,text,boolean,boolean,uuid,timestamptz,uuid,jsonb)'::regprocedure] loop
  execute format('revoke all on function %s from public,anon',fn);
  execute format('grant execute on function %s to authenticated',fn);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
