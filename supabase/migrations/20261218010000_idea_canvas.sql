-- Visual metadata only. A project board never grants project membership.
begin;
create table public.writing_idea_boards (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, project_id uuid, name text not null check(length(btrim(name)) between 1 and 80),
 groups jsonb not null default '[]' check(jsonb_typeof(groups)='array' and jsonb_array_length(groups)<=200),
 revision bigint not null default 1, mutation_id uuid not null,
 updated_at timestamptz not null default now(),
 primary key(user_id,id),
 foreign key(user_id,project_id) references public.writing_projects(user_id,id) on delete cascade
);
create index idea_boards_project on public.writing_idea_boards(user_id,project_id);
create table public.writing_idea_positions (
 user_id uuid not null, board_id uuid not null, idea_id uuid not null,
 x int not null check(abs(x)<=1000000), y int not null check(abs(y)<=1000000),
 width int not null check(width between 200 and 560),
 color text not null check(color in ('cream','blue','sage','lavender','rose','amber','gray')),
 expanded boolean not null, group_id uuid,
 primary key(user_id,board_id,idea_id),
 foreign key(user_id,board_id) references public.writing_idea_boards(user_id,id) on delete cascade,
 foreign key(user_id,idea_id) references public.writing_ideas(user_id,id) on delete cascade
);
create index idea_positions_idea on public.writing_idea_positions(user_id,idea_id);
alter table public.writing_idea_boards enable row level security;
alter table public.writing_idea_positions enable row level security;
revoke all on public.writing_idea_boards, public.writing_idea_positions from public,anon,authenticated;
grant select on public.writing_idea_boards, public.writing_idea_positions to authenticated;
create policy own_boards on public.writing_idea_boards for select to authenticated
 using(user_id=(select auth.uid()) and (select public.workspace_has_pro_access()));
create policy own_positions on public.writing_idea_positions for select to authenticated
 using(user_id=(select auth.uid()) and (select public.workspace_has_pro_access()));

-- A virtual default board exists even before the first layout mutation.
-- Its id is the project id, or the owner id for the all-thoughts canvas.
create function public.workspace_idea_canvas(p_owner uuid,p_project uuid,p_board uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 u uuid:=public.workspace_project_owner();
 b public.writing_idea_boards;
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_project is not null and not exists(select from public.writing_projects where user_id=u and id=p_project)
 then raise exception 'project_not_found'; end if;
 select * into b from public.writing_idea_boards where user_id=u and id=p_board;
 if (b.id is null and p_board is distinct from coalesce(p_project,u))
    or (b.id is not null and b.project_id is distinct from p_project)
 then raise exception 'resource_not_found'; end if;
 return jsonb_build_object(
  'user_id',u,'id',p_board,'revision',coalesce(b.revision,0),'mutation_id',b.mutation_id,
  'name',coalesce(b.name,'Canvas'),'groups',coalesce(b.groups,'[]'::jsonb),
  'projects',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
    from public.writing_projects where user_id=u and status<>'archived'),'[]'),
  'boards',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
    from public.writing_idea_boards where user_id=u and project_id is not distinct from p_project
      and id<>coalesce(p_project,u)),'[]'),
  'items',coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'body',left(i.body,1000),'long',length(i.body)>1000,'revision',i.revision,
    'place',to_jsonb(pos)-'board_id'-'user_id'-'idea_id') order by i.created_at,i.id)
    from public.writing_ideas i left join public.writing_idea_positions pos
      on pos.user_id=u and pos.board_id=p_board and pos.idea_id=i.id
    where i.user_id=u and i.archived_at is null and (p_project is null or exists (
      select from public.writing_idea_projects where user_id=u and idea_id=i.id and project_id=p_project
    ))),'[]'));
end $$;

-- One revision for a complete gesture. Only changed placements are sent.
create function public.workspace_save_canvas(p_owner uuid,p_project uuid,p_board uuid,p_revision bigint,
 p_mutation uuid,p_name text,p_groups jsonb,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=public.workspace_project_owner();
 b public.writing_idea_boards;
begin
 if u is null or u is distinct from p_owner then raise exception 'account_changed'; end if;
 if p_board is null or p_mutation is null or p_revision is null or p_name is null
    or length(btrim(p_name)) not between 1 and 80 or jsonb_typeof(p_groups) is distinct from 'array'
    or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_groups)>200
    or octet_length(p_groups::text)>120000 or octet_length(p_changes::text)>4000000
 then raise exception 'invalid_canvas'; end if;
 if p_project is not null and not exists(select from public.writing_projects where user_id=u and id=p_project and status<>'archived')
 then raise exception 'project_not_found'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text || ':canvas:' || p_board::text,0));
 select * into b from public.writing_idea_boards where user_id=u and id=p_board for update;
 if b.id is not null and b.project_id is distinct from p_project then raise exception 'resource_not_found'; end if;
 if b.mutation_id=p_mutation then
   return jsonb_build_object('user_id',u,'id',b.id,'revision',b.revision,'mutation_id',b.mutation_id);
 end if;
 if coalesce(b.revision,0)<>p_revision then raise exception 'canvas_revision_conflict'; end if;
 -- Canonicalize the group payload, including its types. No extra user content.
 if (select count(distinct g.id) from jsonb_to_recordset(p_groups) as g(id uuid,name text,x int,y int,w int,h int)
   where length(btrim(g.name)) between 1 and 80 and abs(g.x)<=1000000 and abs(g.y)<=1000000
     and g.w between 260 and 1000000 and g.h between 200 and 1000000 and p_groups @> jsonb_build_array(to_jsonb(g)))
   <>jsonb_array_length(p_groups) then raise exception 'invalid_canvas'; end if;
 if exists(select from jsonb_to_recordset(p_changes) as c(id uuid,group_id uuid,removed boolean)
    where not exists(select from public.writing_ideas i where i.id=c.id and i.user_id=u and i.archived_at is null)
      or (p_project is not null and not exists(select from public.writing_idea_projects l
          where l.user_id=u and l.idea_id=c.id and l.project_id=p_project))
      or (c.group_id is not null and not p_groups @> jsonb_build_array(jsonb_build_object('id',c.group_id))))
 then raise exception 'invalid_resource_selection'; end if;
 insert into public.writing_idea_boards(user_id,id,project_id,name,groups,mutation_id)
 values(u,p_board,p_project,p_name,p_groups,p_mutation)
 on conflict(user_id,id) do update set name=excluded.name,groups=excluded.groups,
   mutation_id=excluded.mutation_id,revision=writing_idea_boards.revision+1,updated_at=now()
 returning * into b;
 delete from public.writing_idea_positions where user_id=u and board_id=p_board and idea_id in
   (select id from jsonb_to_recordset(p_changes) as c(id uuid,removed boolean) where removed);
 insert into public.writing_idea_positions(user_id,board_id,idea_id,x,y,width,color,expanded,group_id)
 select u,p_board,id,x,y,width,color,expanded,group_id from jsonb_to_recordset(p_changes)
   as c(id uuid,x int,y int,width int,color text,expanded boolean,group_id uuid,removed boolean)
 where not coalesce(removed,false)
 on conflict(user_id,board_id,idea_id) do update set x=excluded.x,y=excluded.y,width=excluded.width,
   expanded=excluded.expanded,color=excluded.color,group_id=excluded.group_id;
 return jsonb_build_object('user_id',u,'id',b.id,'revision',b.revision,'mutation_id',b.mutation_id);
end $$;
revoke all on function public.workspace_idea_canvas(uuid,uuid,uuid),
 public.workspace_save_canvas(uuid,uuid,uuid,bigint,uuid,text,jsonb,jsonb) from public,anon;
grant execute on function public.workspace_idea_canvas(uuid,uuid,uuid),
 public.workspace_save_canvas(uuid,uuid,uuid,bigint,uuid,text,jsonb,jsonb) to authenticated;
commit;
