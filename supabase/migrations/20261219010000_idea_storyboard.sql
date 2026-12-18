-- Only the order and display metadata are local to a storyboard.
begin;
create table public.writing_storyboards (
 user_id uuid not null references auth.users(id) on delete cascade,
 board_id uuid not null, project_id uuid,
 revision bigint not null, mutation_id uuid not null,
 primary key(user_id,board_id),
 foreign key(user_id,project_id) references public.writing_projects(user_id,id) on delete cascade
);
create index writing_storyboards_project on public.writing_storyboards(user_id,project_id);
create table public.writing_story_columns (
 user_id uuid not null, board_id uuid not null, id uuid not null,
 position int not null, name text not null check(length(btrim(name)) between 1 and 100),
 collapsed boolean not null, cards uuid[] not null,
 document_id uuid references public.writing_documents(id) on delete set null,
 primary key(user_id,board_id,id),
 foreign key(user_id,board_id) references public.writing_storyboards on delete cascade
);
create index writing_story_chapter on public.writing_story_columns(document_id,user_id);
create table public.writing_idea_marks (
 user_id uuid not null, idea_id uuid not null, pinned boolean not null,
 revision bigint not null, mutation_id uuid not null,
 primary key(user_id,idea_id),
 foreign key(user_id,idea_id) references public.writing_ideas on delete cascade
);
create table public.writing_idea_documents (
 user_id uuid not null, idea_id uuid not null,
 document_id uuid not null references public.writing_documents(id) on delete cascade,
 primary key(user_id,idea_id,document_id),
 foreign key(user_id,idea_id) references public.writing_idea_marks on delete cascade
);
create index writing_idea_document on public.writing_idea_documents(document_id,user_id);
do $$
declare tab text;
begin
 foreach tab in array array['writing_storyboards','writing_story_columns','writing_idea_marks','writing_idea_documents'] loop
  execute format('alter table public.%I enable row level security',tab);
  execute format('revoke all on public.%I from public,anon,authenticated',tab);
  execute format('grant select on public.%I to authenticated',tab);
  execute format('create policy own_rows on public.%I for select to authenticated using
    (user_id=(select auth.uid()) and (select public.workspace_has_pro_access()))',tab);
 end loop;
end $$;

create function public.workspace_storyboard(p_owner uuid,p_project uuid,p_board uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 board jsonb:=public.workspace_idea_canvas(p_owner,p_project,p_board);
 r public.writing_storyboards;
begin
 select * into r from public.writing_storyboards where user_id=p_owner and board_id=p_board;
 return jsonb_build_object('user_id',p_owner,'id',p_board,'revision',coalesce(r.revision,0),
  'mutation_id',r.mutation_id,'projects',board->'projects','boards',board->'boards',
  'columns',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'cards',c.cards,
    'document_id',c.document_id,'collapsed',c.collapsed) order by position)
    from public.writing_story_columns c where c.user_id=p_owner and c.board_id=p_board),'[]'),
  'items',coalesce((select jsonb_agg((i.value-'place')||jsonb_build_object(
    'pinned',coalesce(m.pinned,false),'mark_revision',coalesce(m.revision,0),
    'documents',coalesce((select jsonb_agg(document_id) from public.writing_idea_documents d
       where d.user_id=p_owner and d.idea_id=m.idea_id),'[]')) order by i.n)
    from jsonb_array_elements(board->'items') with ordinality i(value,n)
    left join public.writing_idea_marks m on m.user_id=p_owner and m.idea_id=(i.value->>'id')::uuid
    where p_board=coalesce(p_project,p_owner) or jsonb_typeof(i.value->'place')='object'),'[]'),
  'documents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title) order by title,id)
    from public.writing_documents where user_id=p_owner and status='active'),'[]'));
end $$;

create function public.workspace_save_storyboard(p_owner uuid,p_project uuid,p_board uuid,p_revision bigint,
 p_mutation uuid,p_columns jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); r public.writing_storyboards; ids uuid[];
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_board is null or p_mutation is null or p_columns is null or jsonb_typeof(p_columns)<>'array'
  or jsonb_array_length(p_columns) not between 1 and 150 or pg_column_size(p_columns)>1048576
 then raise exception 'invalid_storyboard'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_board::text,37));
 select * into r from public.writing_storyboards where user_id=u and board_id=p_board for update;
 if (found and r.project_id is distinct from p_project)
  or (p_project is not null and not exists(select from public.writing_projects where user_id=u and id=p_project))
  or (p_board<>coalesce(p_project,u) and not exists(select from public.writing_idea_boards where user_id=u
     and id=p_board and project_id is not distinct from p_project))
 then raise exception 'resource_not_found'; end if;
 if r.mutation_id=p_mutation then return jsonb_build_object('user_id',u,'revision',r.revision,'mutation_id',p_mutation); end if;
 if coalesce(r.revision,0) is distinct from p_revision then raise exception 'story_revision_conflict'; end if;
 select array_agg(id::uuid) into ids from jsonb_array_elements(p_columns) c,
 lateral jsonb_array_elements_text(c->'cards') a(id);
 if coalesce(cardinality(ids),0)<>(select count(distinct id) from unnest(ids) a(id))
 or exists(select from unnest(ids) a(id) where
   not exists(select from public.writing_ideas i where i.user_id=u and i.id=a.id and i.archived_at is null)
   or (p_project is not null and not exists(select from public.writing_idea_projects l
      where l.user_id=u and l.idea_id=a.id and l.project_id=p_project))
   or (p_board<>coalesce(p_project,u) and not exists(select from public.writing_idea_positions t
      where t.user_id=u and t.board_id=p_board and t.idea_id=a.id)))
 or exists(select from jsonb_array_elements(p_columns) c where c->>'document_id' is not null and
   not exists(select from public.writing_documents d where d.id=(c->>'document_id')::uuid and d.user_id=u and
     (d.status='active' or exists(select from public.writing_story_columns old where old.user_id=u
      and old.board_id=p_board and old.id=(c->>'id')::uuid and old.document_id=d.id))))
 then raise exception 'invalid_resource_selection'; end if;
 insert into public.writing_storyboards(user_id,board_id,project_id,revision,mutation_id)
 values(u,p_board,p_project,p_revision+1,p_mutation)
 on conflict(user_id,board_id) do update set revision=excluded.revision,mutation_id=excluded.mutation_id;
 -- Atomically replace only this board's ordered metadata. Thoughts stay intact.
 delete from public.writing_story_columns where user_id=u and board_id=p_board;
 insert into public.writing_story_columns(user_id,board_id,id,position,name,collapsed,cards,document_id)
 select u,p_board,(c->>'id')::uuid,n,c->>'name',(c->>'collapsed')::boolean,
    array(select jsonb_array_elements_text(c->'cards')::uuid),(c->>'document_id')::uuid
 from jsonb_array_elements(p_columns) with ordinality cols(c,n);
 return jsonb_build_object('user_id',u,'revision',p_revision+1,'mutation_id',p_mutation);
end $$;

create function public.workspace_mark_idea(p_owner uuid,p_idea uuid,p_revision bigint,p_mutation uuid,
 p_pinned boolean,p_documents uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.workspace_project_owner(); m public.writing_idea_marks;
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 perform 1 from public.writing_ideas where user_id=u and id=p_idea and archived_at is null for update;
 if not found then raise exception 'resource_not_found'; end if;
 select * into m from public.writing_idea_marks where user_id=u and idea_id=p_idea;
 if m.mutation_id=p_mutation then return jsonb_build_object('user_id',u,'revision',m.revision,'mutation_id',p_mutation); end if;
 if coalesce(m.revision,0) is distinct from p_revision then raise exception 'story_revision_conflict'; end if;
 if p_documents is null or cardinality(p_documents)>200 or exists(
  select from unnest(p_documents) a(id) where not exists(select from public.writing_documents d
    where d.id=a.id and d.user_id=u and (d.status='active' or exists(
      select from public.writing_idea_documents old where old.user_id=u and old.idea_id=p_idea and old.document_id=d.id))))
 then raise exception 'invalid_resource_selection'; end if;
 insert into public.writing_idea_marks values(u,p_idea,p_pinned,p_revision+1,p_mutation)
 on conflict(user_id,idea_id) do update set pinned=excluded.pinned,revision=excluded.revision,mutation_id=excluded.mutation_id;
 delete from public.writing_idea_documents where user_id=u and idea_id=p_idea and document_id<>all(p_documents);
 insert into public.writing_idea_documents select u,p_idea,unnest(p_documents) on conflict do nothing;
 return jsonb_build_object('user_id',u,'revision',p_revision+1,'mutation_id',p_mutation);
end $$;

create function public.workspace_manuscript_ideas(p_owner uuid,p_document uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare u uuid:=public.workspace_project_owner();
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_document is not null and not exists(select from public.writing_documents where user_id=u and id=p_document and status='active')
 then raise exception 'document_not_found'; end if;
 return jsonb_build_object('user_id',u,'items',(
 with linked as (
   select idea_id from public.writing_idea_documents where user_id=u and document_id=p_document
   union
   select a.id from public.writing_story_columns c join public.writing_storyboards s using(user_id,board_id)
   cross join lateral unnest(c.cards) a(id)
   where c.user_id=u and c.document_id=p_document and
    (s.project_id is null or exists(select from public.writing_idea_projects p where p.user_id=u
      and p.idea_id=a.id and p.project_id=s.project_id)) and
    (s.board_id=coalesce(s.project_id,u) or exists(select from public.writing_idea_positions t
      where t.user_id=u and t.board_id=s.board_id and t.idea_id=a.id))
 ), relevant as (
   select idea_id from linked union select idea_id from public.writing_idea_marks where user_id=u and pinned
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'body',i.body,'linked',l.idea_id is not null,
    'pinned',coalesce(m.pinned,false)) order by i.updated_at desc),'[]')
 from relevant r join public.writing_ideas i on i.user_id=u and i.id=r.idea_id
 left join linked l on l.idea_id=i.id left join public.writing_idea_marks m on m.user_id=u and m.idea_id=i.id
 where i.archived_at is null));
end $$;
revoke all on function public.workspace_storyboard(uuid,uuid,uuid),
 public.workspace_save_storyboard(uuid,uuid,uuid,bigint,uuid,jsonb),
 public.workspace_mark_idea(uuid,uuid,bigint,uuid,boolean,uuid[]),
 public.workspace_manuscript_ideas(uuid,uuid) from public,anon;
grant execute on function public.workspace_storyboard(uuid,uuid,uuid),
 public.workspace_save_storyboard(uuid,uuid,uuid,bigint,uuid,jsonb),
 public.workspace_mark_idea(uuid,uuid,bigint,uuid,boolean,uuid[]),
 public.workspace_manuscript_ideas(uuid,uuid) to authenticated;
commit;
